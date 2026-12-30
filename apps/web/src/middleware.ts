import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import type { RoleName } from '@bustix/shared-types';

const ADMIN_ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'];

function secret() {
  return new TextEncoder().encode(process.env.JWT_ACCESS_SECRET || 'dev-access-secret-change-me-0123456789abcdef0123456789abcdef');
}

interface Session {
  sub: string;
  role: RoleName;
}

async function readSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.role !== 'string') return null;
    if (payload.typ && payload.typ !== 'access') return null;
    return { sub: payload.sub, role: payload.role as RoleName };
  } catch {
    return null;
  }
}

function buildRefreshRedirect(req: NextRequest, nextPath: string) {
  const url = req.nextUrl.clone();
  url.pathname = '/api/auth/refresh';
  url.search = `?next=${encodeURIComponent(nextPath)}`;
  return url;
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const fullPath = `${pathname}${search}`;

  const accessToken = req.cookies.get('bt_access')?.value;
  const refreshToken = req.cookies.get('bt_refresh')?.value;
  const session = await readSession(accessToken);

  const authPages = ['/login', '/register', '/forgot-password', '/reset-password'];
  const isAuthPage = authPages.includes(pathname);
  const isAdminArea = pathname === '/admin' || pathname.startsWith('/admin/');
  const protectedPrefixes = ['/admin', '/my-bookings', '/profile'];
  const needsAuth = protectedPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!session) {
    if ((needsAuth || isAuthPage) && refreshToken) {
      const next = isAuthPage ? (pathname === '/login' || pathname === '/register' ? '/' : fullPath) : fullPath;
      return NextResponse.redirect(buildRefreshRedirect(req, next));
    }
    if (needsAuth) {
      const url = req.nextUrl.clone();
      url.pathname = '/login';
      url.search = `?next=${encodeURIComponent(fullPath)}`;
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (isAuthPage) {
    const url = req.nextUrl.clone();
    url.pathname = ADMIN_ROLES.includes(session.role) ? '/admin' : '/';
    url.search = '';
    return NextResponse.redirect(url);
  }

  if (isAdminArea && !ADMIN_ROLES.includes(session.role)) {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/my-bookings',
    '/my-bookings/:path*',
    '/profile',
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
  ],
};
