import { Body, Controller, Get, Param, Patch, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import {
  paginationQuerySchema,
  userAdminUpdateSchema,
  type UserAdminUpdateInput,
} from '@bustix/validation';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { UsersService } from './users.service';

const userListQuerySchema = paginationQuerySchema.extend({
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF', 'CUSTOMER']).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
});

const rolePermissionsSchema = z.object({ permissions: z.array(z.string().min(1)).max(50) });

@ApiBearerAuth()
@Controller('admin')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  @Roles('SUPER_ADMIN', 'ADMIN')
  async list(@Query(zquery(userListQuerySchema)) query: z.infer<typeof userListQuerySchema>) {
    return this.users.list(query);
  }

  @Get('users/:id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  async findOne(@Param('id') id: string) {
    return this.users.findOne(id);
  }

  @Patch('users/:id')
  @Roles('SUPER_ADMIN', 'ADMIN')
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body(zbody(userAdminUpdateSchema)) input: UserAdminUpdateInput,
    @Req() req: Request,
  ) {
    return this.users.adminUpdate(actor, id, input, {
      ip: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Get('roles')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async roles() {
    return this.users.listRoles();
  }

  @Get('permissions')
  @Roles('SUPER_ADMIN', 'ADMIN')
  async permissions() {
    return this.users.listPermissions();
  }

  @Put('roles/:id/permissions')
  @Roles('SUPER_ADMIN')
  async updateRolePermissions(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body(zbody(rolePermissionsSchema)) body: z.infer<typeof rolePermissionsSchema>,
    @Req() req: Request,
  ) {
    return this.users.updateRolePermissions(actor.id, id, body.permissions, {
      ip: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
