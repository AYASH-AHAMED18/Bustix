import type { RoleName } from '@bustix/shared-types';

export function initials(name: string | null | undefined) {
  if (!name) return 'BX';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export const ROLE_LABELS_FALLBACK: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  BOOKING_STAFF: 'Booking Staff',
  CUSTOMER: 'Customer',
};

export const ADMIN_ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'];
export const MANAGEMENT_ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

export function isAdminRole(role: string | undefined | null) {
  return !!role && (ADMIN_ROLES as string[]).includes(role);
}

export function isManagementRole(role: string | undefined | null) {
  return !!role && (MANAGEMENT_ROLES as string[]).includes(role);
}

export function hasPermission(user: { role?: string; permissions?: string[] } | null | undefined, permission: string) {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  return (user.permissions ?? []).includes(permission);
}
