import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from './auth.decorators';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      // Public routes still get the authenticated user attached when a valid
      // token is supplied (used to personalise seat availability & limits).
      const request = context.switchToHttp().getRequest();
      const hasAuth = Boolean(request.headers?.authorization) || Boolean(request.cookies?.bt_access);
      if (!hasAuth) return true;
      try {
        await (super.canActivate(context) as Promise<boolean>);
      } catch {
        // Ignore invalid tokens on public routes.
      }
      return true;
    }
    return (await super.canActivate(context)) as boolean;
  }

  override handleRequest<TUser = unknown>(err: unknown, user: TUser): TUser {
    if (err || !user) {
      throw err instanceof Error && err.name !== 'Error' ? err : new UnauthorizedException('Authentication required');
    }
    return user;
  }
}
