import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { Request } from 'express';
import { ROLE_PERMISSIONS, type RoleName } from '@bustix/shared-config';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppError } from '../../common/http';
import { randomHex, randomToken, sha256Hex } from '../../common/crypto.util';
import { toUserDto, userWithRoleInclude, type UserWithRole } from '../users/users.mapper';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  refreshExpiresAt: Date;
}

const REFRESH_TTL_DAYS_DEFAULT = 7;
const PASSWORD_RESET_TTL_MINUTES = 30;


function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (/^0\d{9}$/.test(digits)) return `94${digits.slice(1)}`;
  return digits;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  private argonOptions(): argon2.Options {
    return {
      type: argon2.argon2id,
      memoryCost: Number(this.config.get('ARGON2_MEMORY_COST') ?? 19456),
      timeCost: Number(this.config.get('ARGON2_TIME_COST') ?? 2),
      parallelism: Number(this.config.get('ARGON2_PARALLELISM') ?? 1),
    };
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, this.argonOptions());
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  private signAccessToken(user: { id: string; email: string; role: RoleName }): string {
    const ttl = Number(this.config.get('JWT_ACCESS_TTL_SECONDS') ?? 1800);
    return this.jwt.sign(
      { sub: user.id, email: user.email, role: user.role, typ: 'access' },
      { secret: this.config.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret', expiresIn: ttl },
    );
  }

  private async issueTokens(
    user: { id: string; email: string; role: RoleName },
    ip: string | null,
    userAgent: string | null,
    familyId?: string,
  ): Promise<IssuedTokens> {
    const ttlDays = Number(this.config.get('JWT_REFRESH_TTL_DAYS') ?? REFRESH_TTL_DAYS_DEFAULT);
    const refreshToken = randomToken(48);
    const refreshExpiresAt = new Date(Date.now() + ttlDays * 24 * 3600 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(refreshToken),
        familyId: familyId ?? randomToken(12),
        expiresAt: refreshExpiresAt,
        ip,
        userAgent: userAgent?.slice(0, 250) ?? null,
      },
    });
    return {
      accessToken: this.signAccessToken(user),
      refreshToken,
      csrfToken: randomHex(24),
      refreshExpiresAt,
    };
  }

  private async loadUser(id: string): Promise<UserWithRole> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: userWithRoleInclude });
    if (!user) throw AppError.notFound('User');
    return user as UserWithRole;
  }

  async register(input: RegisterInput, ip: string | null, userAgent: string | null) {
    const normalizedPhone = input.phone ? normalizePhone(input.phone) : null;
    const email = input.email ? input.email : normalizedPhone ? `guest-${normalizedPhone}@bustix.local` : null;
    if (!email) throw new AppError('CONTACT_REQUIRED', 'Provide an email or phone number');

    const existingEmail = await this.prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw AppError.conflict('EMAIL_TAKEN', 'An account with this email already exists');
    }
    if (normalizedPhone) {
      const existingPhone = await this.prisma.user.findUnique({ where: { phone: normalizedPhone } });
      if (existingPhone) {
        throw AppError.conflict('PHONE_TAKEN', 'An account with this phone number already exists');
      }
    }
    const role = await this.prisma.role.findUnique({ where: { name: 'CUSTOMER' } });
    if (!role) throw new AppError('SETUP_INCOMPLETE', 'Roles are not seeded. Run the database seed.', 500);

    const passwordHash = await this.hashPassword(input.password);
    const created = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: input.fullName,
        phone: normalizedPhone,
        gender: input.gender,
        roleId: role.id,
        status: 'ACTIVE',
      },
      include: userWithRoleInclude,
    });
    const user = created as UserWithRole;
    await this.notifications.create({
      userId: user.id,
      type: 'WELCOME',
      title: 'Welcome to Bustix',
      message: `Hi ${user.fullName}, your Bustix account is ready. Search routes, pick your seat in 3D and travel with confidence.`,
      email: user.email,
    });
    const tokens = await this.issueTokens({ id: user.id, email: user.email, role: 'CUSTOMER' }, ip, userAgent);
    return { user: toUserDto(user), ...tokens };
  }

  async login(input: LoginInput, ip: string | null, userAgent: string | null) {
    const where = input.email ? { email: input.email } : { phone: normalizePhone(input.phone!) };
    const found = await this.prisma.user.findUnique({
      where,
      include: userWithRoleInclude,
    });
    if (!found) {
      // Equalise timing for unknown accounts.
      await this.verifyPassword('$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzySdlxw$0000000000000000000000000000000000000000000', input.password);
      throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password', 401);
    }
    const valid = await this.verifyPassword(found.passwordHash, input.password);
    if (!valid) throw new AppError('INVALID_CREDENTIALS', 'Invalid email or password', 401);
    if (found.status !== 'ACTIVE') {
      throw new AppError('ACCOUNT_DISABLED', 'This account is inactive. Please contact support.', 403);
    }
    const user = found as UserWithRole;
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: userWithRoleInclude,
    });
    const role = user.role.name as RoleName;
    const tokens = await this.issueTokens({ id: user.id, email: user.email, role }, ip, userAgent);
    return { user: toUserDto(updated as UserWithRole), ...tokens };
  }

  async refresh(refreshToken: string | undefined | null, ip: string | null, userAgent: string | null) {
    if (!refreshToken) throw new AppError('REFRESH_MISSING', 'No refresh token was provided', 401);
    const tokenHash = sha256Hex(refreshToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { role: true } } },
    });
    if (!record) throw new AppError('INVALID_REFRESH_TOKEN', 'Session is no longer valid. Please sign in again.', 401);

    if (record.revokedAt) {
      // Token reuse detected – revoke the entire rotation family.
      await this.prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError('REFRESH_REUSE_DETECTED', 'Session was already rotated. Please sign in again.', 401);
    }
    if (record.expiresAt.getTime() <= Date.now()) {
      throw new AppError('REFRESH_EXPIRED', 'Your session has expired. Please sign in again.', 401);
    }
    if (record.user.status !== 'ACTIVE') {
      throw new AppError('ACCOUNT_DISABLED', 'This account is inactive. Please contact support.', 403);
    }

    const role = record.user.role.name as RoleName;
    const ttlDays = Number(this.config.get('JWT_REFRESH_TTL_DAYS') ?? REFRESH_TTL_DAYS_DEFAULT);
    const newRefreshToken = randomToken(48);
    const newHash = sha256Hex(newRefreshToken);
    const newExpiresAt = new Date(Date.now() + ttlDays * 24 * 3600 * 1000);

    const rotated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: record.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedByTokenHash: newHash },
      });
      if (claimed.count === 0) return false;
      await tx.refreshToken.create({
        data: {
          userId: record.userId,
          tokenHash: newHash,
          familyId: record.familyId,
          expiresAt: newExpiresAt,
          ip,
          userAgent: userAgent?.slice(0, 250) ?? null,
        },
      });
      return true;
    });

    if (!rotated) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError('REFRESH_REUSE_DETECTED', 'Session was already rotated. Please sign in again.', 401);
    }

    const user = await this.loadUser(record.userId);
    return {
      user: toUserDto(user),
      accessToken: this.signAccessToken({ id: user.id, email: user.email, role }),
      refreshToken: newRefreshToken,
      csrfToken: randomHex(24),
      refreshExpiresAt: newExpiresAt,
    } satisfies IssuedTokens & { user: ReturnType<typeof toUserDto> };
  }

  async logout(refreshToken: string | undefined | null): Promise<{ loggedOut: boolean }> {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: sha256Hex(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { loggedOut: true };
  }

  async forgotPassword(email: string, ip: string | null): Promise<{ sent: boolean; devResetToken?: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') {
      return { sent: true };
    }
    await this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
    const rawToken = randomToken(32);
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(rawToken),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60_000),
        ip,
      },
    });
    const webOrigin = (this.config.get<string>('WEB_ORIGIN') ?? 'http://localhost:3000').split(',')[0];
    const resetUrl = `${webOrigin}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await this.notifications.create({
      userId: user.id,
      type: 'PASSWORD_RESET',
      title: 'Reset your Bustix password',
      message: `We received a request to reset your password. This link expires in ${PASSWORD_RESET_TTL_MINUTES} minutes. If you did not request this, you can safely ignore this email.`,
      email: user.email,
      emailCta: { label: 'Reset password', url: resetUrl },
    });
    const devToken = this.config.get('NODE_ENV') !== 'production' && this.config.get('EMAIL_DRIVER') !== 'smtp';
    return devToken ? { sent: true, devResetToken: rawToken } : { sent: true };
  }

  async resetPassword(input: ResetPasswordInput, ip: string | null): Promise<{ reset: boolean }> {
    const tokenHash = sha256Hex(input.token);
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      throw new AppError('INVALID_RESET_TOKEN', 'This password reset link is invalid or has expired.', 400);
    }
    const passwordHash = await this.hashPassword(input.password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.notifications.create({
      userId: record.userId,
      type: 'PASSWORD_RESET',
      title: 'Your password was changed',
      message: 'Your Bustix password has been reset successfully. All other sessions have been signed out. If this was not you, contact support immediately.',
      email: record.user.email,
    });
    return { reset: true };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    ip: string | null,
    userAgent: string | null,
  ) {
    const user = await this.loadUser(userId);
    const valid = await this.verifyPassword(user.passwordHash, currentPassword);
    if (!valid) throw new AppError('INVALID_PASSWORD', 'Current password is incorrect', 400);
    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    const role = user.role.name as RoleName;
    const tokens = await this.issueTokens({ id: user.id, email: user.email, role }, ip, userAgent);
    return { user: toUserDto((await this.loadUser(userId)) as UserWithRole), ...tokens };
  }

  async getMe(userId: string) {
    const user = await this.loadUser(userId);
    return toUserDto(user);
  }

  permissionsForRole(role: RoleName) {
    return ROLE_PERMISSIONS[role] ?? [];
  }
}
