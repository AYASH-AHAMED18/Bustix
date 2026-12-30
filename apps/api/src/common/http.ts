import {
  ArgumentsHost,
  BadRequestException,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
  CallHandler as NestCallHandler,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import type { ZodError } from 'zod';

export class AppError extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }

  static notFound(entity: string, id?: string) {
    return new AppError('NOT_FOUND', id ? `${entity} not found` : `${entity} not found`, HttpStatus.NOT_FOUND);
  }

  static conflict(code: string, message: string, details?: unknown) {
    return new AppError(code, message, HttpStatus.CONFLICT, details);
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new AppError('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static unauthorized(message = 'Authentication required') {
    return new AppError('UNAUTHORIZED', message, HttpStatus.UNAUTHORIZED);
  }
}

export function zodErrorDetails(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.length ? issue.path.join('.') : '_root';
    fieldErrors[path] = fieldErrors[path] ?? [];
    fieldErrors[path].push(issue.message);
  }
  return fieldErrors;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown;

    if (exception instanceof AppError) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof BadRequestException) {
      const body = exception.getResponse() as Record<string, unknown> | string;
      status = HttpStatus.BAD_REQUEST;
      if (typeof body === 'object' && body) {
        code = String(body.code ?? 'BAD_REQUEST');
        message = String(body.message ?? exception.message);
        details = body.details;
      } else {
        code = 'BAD_REQUEST';
        message = String(body);
      }
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'object' && body) {
        const b = body as Record<string, unknown>;
        code = String(b.code ?? 'HTTP_ERROR');
        message = String(b.message ?? exception.message);
        details = b.details;
      } else {
        code = 'HTTP_ERROR';
        message = String(body);
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'DUPLICATE';
        const target = (exception.meta?.target as string[] | string | undefined) ?? 'record';
        message = `A record with this ${Array.isArray(target) ? target.join(', ') : target} already exists`;
      } else if (exception.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'The requested record could not be found';
      } else if (exception.code === 'P2003') {
        status = HttpStatus.BAD_REQUEST;
        code = 'INVALID_REFERENCE';
        message = 'This operation references a record that does not exist or is still in use';
      } else if (exception.code === 'P2034') {
        status = HttpStatus.CONFLICT;
        code = 'TRANSACTION_CONFLICT';
        message = 'The operation conflicted with another request. Please try again.';
      } else {
        status = HttpStatus.BAD_REQUEST;
        code = `PRISMA_${exception.code}`;
        message = 'Database request failed';
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      if (process.env.NODE_ENV !== 'production') {
        details = process.env.NODE_ENV === 'development' ? exception.stack : undefined;
      }
    }

    if (status >= 500) {
      // eslint-disable-next-line no-console
      console.error(`[error] ${request.method} ${request.originalUrl}`, exception);
    }

    if (response.headersSent) return;

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    });
  }
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

export function isPaginated(value: unknown): value is Paginated<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as { items?: unknown }).items) &&
    typeof (value as { meta?: unknown }).meta === 'object'
  );
}

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: NestCallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((value: unknown) => {
        if (value && typeof value === 'object' && (value as { success?: unknown }).success === true) {
          return value;
        }
        if (isPaginated(value)) {
          return { success: true, data: value.items, meta: value.meta };
        }
        if (value === undefined) {
          return { success: true, data: null };
        }
        return { success: true, data: value };
      }),
    );
  }
}

// Keep imports used for typing only in some build configs
export type { CallHandler };
