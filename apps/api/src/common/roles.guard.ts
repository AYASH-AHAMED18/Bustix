import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleName } from '@bustix/shared-config';
import { ROLES_KEY } from './auth.decorators';
import { AppError } from './http';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest();
    const user = request.user as { role?: RoleName } | undefined;
    if (!user?.role) {
      throw AppError.unauthorized();
    }
    if (!required.includes(user.role)) {
      throw AppError.forbidden('Your role does not allow this action');
    }
    return true;
  }
}
