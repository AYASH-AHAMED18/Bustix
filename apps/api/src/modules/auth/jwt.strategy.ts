import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { ROLE_PERMISSIONS, type RoleName } from '@bustix/shared-config';
import { PrismaService } from '../../database/prisma.service';
import type { AuthUser } from '../../common/auth.decorators';

interface JwtPayload {
  sub: string;
  email: string;
  role: RoleName;
  typ: string;
}

function cookieExtractor(req: Request): string | null {
  const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
  return cookies?.bt_access ?? null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([ExtractJwt.fromAuthHeaderAsBearerToken(), cookieExtractor]),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_ACCESS_SECRET') ?? 'dev-access-secret',
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (!payload?.sub || payload.typ !== 'access') {
      throw new UnauthorizedException('Invalid access token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
    if (!user) throw new UnauthorizedException('Account no longer exists');
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('Account is not active');

    const role = user.role.name as RoleName;
    const dbPermissions = user.role.permissions.map((rp) => rp.permission.code);
    const permissions = dbPermissions.length > 0 ? dbPermissions : ROLE_PERMISSIONS[role] ?? [];
    return { id: user.id, email: user.email, fullName: user.fullName, role, permissions: [...permissions] };
  }
}
