import { Injectable } from '@nestjs/common';
import type { Prisma, RoleName, UserStatus } from '@prisma/client';
import { ROLE_PERMISSIONS, ROLE_LABELS } from '@bustix/shared-config';
import type { UpdateProfileInput, UserAdminUpdateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { AppError } from '../../common/http';
import { AuditService } from '../audit/audit.service';
import { toUserDto, userWithRoleInclude, type UserWithRole } from './users.mapper';

export interface UserListQuery {
  page: number;
  pageSize: number;
  search?: string;
  role?: RoleName;
  status?: UserStatus;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: UserListQuery) {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: { name: query.role } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { phone: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: userWithRoleInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: (rows as UserWithRole[]).map(toUserDto),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      },
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: userWithRoleInclude });
    if (!user) throw AppError.notFound('User');
    const bookingsCount = await this.prisma.booking.count({ where: { userId: id } });
    return { ...toUserDto(user as UserWithRole), bookingsCount };
  }

  async updateProfile(userId: string, input: UpdateProfileInput) {
    const digits = input.phone ? input.phone.replace(/[^0-9]/g, '') : null;
    const phone = digits ? (/^0\d{9}$/.test(digits) ? `94${digits.slice(1)}` : digits) : null;
    if (phone) {
      const existing = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
      if (existing && existing.id !== userId) {
        throw AppError.conflict('PHONE_TAKEN', 'An account with this phone number already exists');
      }
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        fullName: input.fullName,
        phone,
        ...(input.gender ? { gender: input.gender } : {}),
      },
      include: userWithRoleInclude,
    });
    return toUserDto(user as UserWithRole);
  }

  async adminUpdate(
    actor: { id: string; role: RoleName },
    userId: string,
    input: UserAdminUpdateInput,
    meta: { ip?: string | null; userAgent?: string | null },
  ) {
    const target = await this.prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
    if (!target) throw AppError.notFound('User');
    const targetRole = target.role.name as RoleName;

    if (target.id === actor.id && input.status && input.status !== 'ACTIVE') {
      throw new AppError('SELF_LOCKOUT', 'You cannot deactivate your own account', 400);
    }
    if (targetRole === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw AppError.forbidden('Only a Super Admin can modify a Super Admin account');
    }
    if (input.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      throw AppError.forbidden('Only a Super Admin can grant the Super Admin role');
    }
    if (target.id === actor.id && input.role && input.role !== actor.role) {
      throw new AppError('SELF_ROLE_CHANGE', 'You cannot change your own role', 400);
    }

    const data: Prisma.UserUpdateInput = {};
    if (input.status) data.status = input.status;
    if (input.role) {
      const role = await this.prisma.role.findUnique({ where: { name: input.role } });
      if (!role) throw new AppError('INVALID_ROLE', 'Role does not exist', 400);
      data.role = { connect: { id: role.id } };
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      include: userWithRoleInclude,
    });

    if (input.status && input.status !== 'ACTIVE') {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.audit.record({
      userId: actor.id,
      action: 'user.update',
      entity: 'User',
      entityId: userId,
      metadata: { changes: input, targetEmail: target.email },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    return toUserDto(updated as UserWithRole);
  }

  async listRoles() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
      orderBy: { name: 'asc' },
    });
    return roles.map((role) => {
      const name = role.name as RoleName;
      const dbPerms = role.permissions.map((rp) => rp.permission.code);
      return {
        id: role.id,
        name,
        label: ROLE_LABELS[name] ?? name,
        description: role.description,
        userCount: role._count.users,
        permissions: dbPerms.length > 0 ? dbPerms : ROLE_PERMISSIONS[name] ?? [],
      };
    });
  }

  async listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  async updateRolePermissions(actorId: string, roleId: string, codes: string[], meta: { ip?: string | null; userAgent?: string | null }) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw AppError.notFound('Role');
    if (role.name === 'SUPER_ADMIN') {
      throw new AppError('ROLE_LOCKED', 'Super Admin permissions cannot be reduced', 400);
    }
    const permissions = await this.prisma.permission.findMany({ where: { code: { in: codes } } });
    if (permissions.length !== codes.length) {
      throw new AppError('INVALID_PERMISSION', 'One or more permission codes are invalid', 400);
    }
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: permissions.map((p) => ({ roleId, permissionId: p.id })),
        skipDuplicates: true,
      }),
    ]);
    await this.audit.record({
      userId: actorId,
      action: 'role.permissions.update',
      entity: 'Role',
      entityId: roleId,
      metadata: { role: role.name, permissions: codes },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { roleId, permissions: codes };
  }
}
