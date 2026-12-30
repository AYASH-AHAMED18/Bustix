import { cookies } from 'next/headers';
import { jwtVerify } from 'jose';
import type { ApiEnvelope, RoleName, UserDto } from '@bustix/shared-types';

export const ACCESS_COOKIE = 'bt_access';
export const REFRESH_COOKIE = 'bt_refresh';
export const CSRF_COOKIE = 'bt_csrf';

export interface SessionPayload {
  sub: string;
  email: string;
  role: RoleName;
  typ?: string;
}

function accessSecret() {
  return new TextEncoder().encode(process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me-0123456789abcdef0123456789abcdef');
}

export async function verifyAccessToken(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, accessSecret(), { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.email !== 'string' || typeof payload.role !== 'string') return null;
    return { sub: payload.sub, email: payload.email, role: payload.role as RoleName, typ: payload.typ as string | undefined };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  const token = cookies().get(ACCESS_COOKIE)?.value;
  return verifyAccessToken(token);
}

const API_INTERNAL_URL = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000/api/v1';

/** Server-side fetch forwarding incoming cookies (no refresh handling — middleware handles expiry). */
export async function serverFetch<T>(path: string, init?: { revalidate?: number; cache?: RequestCache }): Promise<T | null> {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const cookieHeader = cookies()
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
  try {
    const res = await fetch(`${API_INTERNAL_URL}${normalized}`, {
      headers: { Accept: 'application/json', ...(cookieHeader ? { Cookie: cookieHeader } : {}) },
      cache: init?.cache ?? 'no-store',
      next: init?.revalidate ? { revalidate: init.revalidate } : undefined,
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as ApiEnvelope<T>;
    if (!payload.success) return null;
    return payload.data;
  } catch {
    return null;
  }
}

export async function getServerUser(): Promise<UserDto | null> {
  const session = await getSession();
  if (!session) return null;
  return serverFetch<UserDto>('/auth/me');
}

export const ADMIN_ROLE_SET: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'];
export const MANAGEMENT_ROLE_SET: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

export function isAdminRole(role: RoleName | undefined | null) {
  return !!role && ADMIN_ROLE_SET.includes(role);
}

export function hasPermission(user: Pick<UserDto, 'role' | 'permissions'> | null | undefined, permission: string) {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  return (user.permissions ?? []).includes(permission as never);
}
