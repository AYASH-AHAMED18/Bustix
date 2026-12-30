import type { Prisma, Role, User } from '@prisma/client';
import { ROLE_PERMISSIONS, type PermissionCode, type RoleName } from '@bustix/shared-config';
import type { UserDto } from '@bustix/shared-types';

export const userWithRoleInclude = {
  role: { include: { permissions: { include: { permission: true } } } },
  _count: { select: { bookings: true } },
} satisfies Prisma.UserInclude;

export type UserWithRole = User & {
  role: Role & { permissions?: { permission: { code: string } }[] };
  _count?: { bookings: number };
};

export function resolvePermissions(role: RoleName, dbPermissions?: string[]): PermissionCode[] {
  if (dbPermissions && dbPermissions.length > 0) return dbPermissions as PermissionCode[];
  return ROLE_PERMISSIONS[role] ?? [];
}

export function toUserDto(user: UserWithRole): UserDto {
  const role = user.role.name as RoleName;
  const dbPermissions = user.role.permissions?.map((rp) => rp.permission.code);
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    gender: user.gender,
    role,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    permissions: resolvePermissions(role, dbPermissions),
    ...(user._count ? { _count: { bookings: user._count.bookings } } : {}),
  };
}
