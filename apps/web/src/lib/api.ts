import type { ApiEnvelope, PaginationMeta } from '@bustix/shared-types';

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(message: string, code = 'REQUEST_FAILED', status = 0, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  cache?: RequestCache;
  signal?: AbortSignal;
  skipRefresh?: boolean;
}

export interface ApiResult<T> {
  data: T;
  meta?: PaginationMeta;
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.split('; ').find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

export function getCsrfToken(): string | undefined {
  return readCookie('bt_csrf');
}

let refreshInFlight: Promise<boolean> | null = null;

export async function refreshClientSession(): Promise<boolean> {
  return refreshSession();
}

async function refreshSession(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        setTimeout(() => {
          refreshInFlight = null;
        }, 0);
      }
    })();
  }
  return refreshInFlight;
}

function buildHeaders(opts: RequestOptions, isFormData: boolean): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  const method = (opts.method ?? 'GET').toUpperCase();
  if (opts.body !== undefined && !isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) || !opts.skipRefresh) {
    const csrf = getCsrfToken();
    if (csrf && !headers['x-csrf-token']) headers['x-csrf-token'] = csrf;
  }
  return headers;
}

/** Browser-side fetch against the same-origin `/api/*` rewrite (cookies included, CSRF header attached). */
export async function apiFetch<T>(path: string, opts: RequestOptions = {}): Promise<ApiResult<T>> {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const url = `/api${normalized}`;
  const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  const method = (opts.method ?? 'GET').toUpperCase();

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !getCsrfToken()) {
    try {
      await fetch('/api/auth/csrf', { credentials: 'include' });
    } catch {
      // backend CSRF middleware only enforces when a session cookie exists
    }
  }

  const attempt = async () => {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: buildHeaders(opts, isFormData),
      body: opts.body === undefined ? undefined : isFormData ? (opts.body as FormData) : JSON.stringify(opts.body),
      cache: opts.cache ?? 'no-store',
      signal: opts.signal,
    });
    return res;
  };

  let res = await attempt();

  if (res.status === 401 && !opts.skipRefresh && !normalized.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await attempt();
    }
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (res.ok) {
      return { data: (await res.text()) as unknown as T };
    }
    throw new ApiError(res.statusText || 'Request failed', 'REQUEST_FAILED', res.status);
  }

  const payload = (await res.json().catch(() => null)) as
    | ApiEnvelope<T>
    | { success: false; error: { code: string; message: string; details?: unknown } }
    | null;

  if (!res.ok || !payload || payload.success === false) {
    const err = payload && payload.success === false ? payload.error : undefined;
    throw new ApiError(err?.message ?? `Request failed (${res.status})`, err?.code ?? 'REQUEST_FAILED', res.status, err?.details);
  }

  return { data: payload.data, meta: payload.meta };
}

/** Convenience: returns only the data payload. */
export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await apiFetch<T>(path, opts);
  return res.data;
}

export interface ApiPage<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Fetches a paginated endpoint (API returns `data: T[]` plus top-level `meta`) and normalises to `{ items, meta }`. */
export async function apiPage<T>(path: string, opts: RequestOptions = {}): Promise<ApiPage<T>> {
  const res = await apiFetch<T[] | ApiPage<T>>(path, opts);
  if (Array.isArray(res.data)) {
    const total = res.meta?.total ?? res.data.length;
    return {
      items: res.data,
      meta: {
        page: res.meta?.page ?? 1,
        pageSize: res.meta?.pageSize ?? total,
        total,
        totalPages: res.meta?.totalPages ?? 1,
      },
    };
  }
  return res.data;
}

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function apiErrorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}
