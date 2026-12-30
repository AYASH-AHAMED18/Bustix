import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const CSRF_EXEMPT_PREFIXES = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
  '/api/v1/payments/webhook/',
];

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class SecurityMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const startedAt = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - startedAt;
      const skip = req.originalUrl.startsWith('/api/docs') || req.originalUrl.includes('favicon');
      if (!skip) {
        // eslint-disable-next-line no-console
        console.log(`[http] ${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
      }
    });

    if (req.method === 'OPTIONS') return next();

    const csrfEnabled = (process.env.CSRF_ENABLED ?? 'true') !== 'false';
    if (!csrfEnabled) return next();
    if (!MUTATING.has(req.method)) return next();

    const path = req.originalUrl.split('?')[0];
    if (CSRF_EXEMPT_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + '/') || path.startsWith(prefix) && prefix.endsWith('/'))) {
      return next();
    }

    const cookies = req.cookies as Record<string, string> | undefined;
    const usesCookieSession = Boolean(cookies?.bt_access || cookies?.bt_refresh);
    if (!usesCookieSession) return next();
    if (req.headers.authorization?.startsWith('Bearer ')) return next();

    const headerToken = req.headers['x-csrf-token'];
    const cookieToken = cookies?.bt_csrf;
    if (!headerToken || !cookieToken || String(headerToken) !== cookieToken) {
      res.status(403).json({
        success: false,
        error: { code: 'CSRF_INVALID', message: 'Invalid or missing CSRF token' },
      });
      return;
    }
    return next();
  }
}
