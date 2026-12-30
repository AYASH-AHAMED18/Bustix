import type { Response } from 'express';
import { randomHex } from '../../common/crypto.util';

export const ACCESS_COOKIE = 'bt_access';
export const REFRESH_COOKIE = 'bt_refresh';
export const CSRF_COOKIE = 'bt_csrf';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
  refreshExpiresAt: Date;
}

function cookieBase() {
  return {
    sameSite: 'lax' as const,
    secure: (process.env.COOKIE_SECURE ?? 'false') === 'true',
    path: '/',
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

export function setAuthCookies(res: Response, tokens: AuthTokens): void {
  const base = cookieBase();
  const accessTtl = Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 1800);
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...base, httpOnly: true, maxAge: accessTtl * 1000 });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...base, httpOnly: true, expires: tokens.refreshExpiresAt });
  res.cookie(CSRF_COOKIE, tokens.csrfToken, { ...base, httpOnly: false, expires: tokens.refreshExpiresAt });
}

export function clearAuthCookies(res: Response): void {
  const base = cookieBase();
  res.clearCookie(ACCESS_COOKIE, { ...base, httpOnly: true });
  res.clearCookie(REFRESH_COOKIE, { ...base, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { ...base, httpOnly: false });
}

export function ensureCsrfToken(res: Response, existing?: string): string {
  const token = existing || randomHex(24);
  const base = cookieBase();
  res.cookie(CSRF_COOKIE, token, { ...base, httpOnly: false, expires: new Date(Date.now() + 7 * 24 * 3600 * 1000) });
  return token;
}
