import { NextResponse, type NextRequest } from 'next/server';

const API_INTERNAL_URL = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000/api/v1';

function getSetCookies(headers: Headers): string[] {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === 'function') return anyHeaders.getSetCookie();
  const raw = headers.get('set-cookie');
  if (!raw) return [];
  return raw.split(/,(?=\s*[a-zA-Z0-9_-]+=)/);
}

function appendCookies(target: NextResponse, upstream: Headers) {
  for (const cookie of getSetCookies(upstream)) {
    target.headers.append('set-cookie', cookie);
  }
}

function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

/** Middleware-driven refresh flow: rotates cookies and redirects back to the originally requested page. */
export async function GET(request: NextRequest) {
  const next = safeNext(request.nextUrl.searchParams.get('next'));
  const refreshToken = request.cookies.get('bt_refresh')?.value;

  if (!refreshToken) {
    const loginUrl = new URL('/login', request.nextUrl.origin);
    if (next !== '/') loginUrl.searchParams.set('next', next);
    const res = NextResponse.redirect(loginUrl);
    res.cookies.delete('bt_access');
    return res;
  }

  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Cookie: `bt_refresh=${encodeURIComponent(refreshToken)}`,
      },
      cache: 'no-store',
    });

    if (upstream.ok) {
      const res = NextResponse.redirect(new URL(next, request.nextUrl.origin));
      appendCookies(res, upstream.headers);
      return res;
    }
  } catch {
    // fall through to login redirect
  }

  const loginUrl = new URL('/login', request.nextUrl.origin);
  if (next !== '/') loginUrl.searchParams.set('next', next);
  const res = NextResponse.redirect(loginUrl);
  res.cookies.delete('bt_access');
  res.cookies.delete('bt_refresh');
  return res;
}

/** Client-side silent refresh endpoint (used by the fetch wrapper on 401). */
export async function POST(request: NextRequest) {
  const cookieHeader = request.headers.get('cookie') ?? '';
  try {
    const upstream = await fetch(`${API_INTERNAL_URL}/auth/refresh`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Cookie: cookieHeader },
      cache: 'no-store',
    });
    const text = await upstream.text();
    const res = new NextResponse(text, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
    });
    appendCookies(res, upstream.headers);
    return res;
  } catch {
    return NextResponse.json(
      { success: false, error: { code: 'REFRESH_FAILED', message: 'Unable to refresh session' } },
      { status: 503 },
    );
  }
}
