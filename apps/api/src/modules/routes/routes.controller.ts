import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { routeCreateSchema, routeUpdateSchema, type RouteCreateInput, type RouteUpdateInput } from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import { RoutesService } from './routes.service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
});
const statusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  cancelUpcomingSchedules: z.boolean().optional(),
});
const archiveQuerySchema = z.object({ cancelUpcoming: z.enum(['true', 'false']).optional() });

@ApiTags('routes')
@Controller()
export class RoutesController {
  constructor(private readonly routes: RoutesService) {}

  @Public()
  @Get('routes')
  async listPublic() {
    return this.routes.listPublic();
  }

  @ApiBearerAuth()
  @Get('admin/routes')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async listAdmin(@Query(zquery(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    return this.routes.listAdmin(query);
  }

  @ApiBearerAuth()
  @Post('admin/routes')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async create(@CurrentUser() user: AuthUser, @Body(zbody(routeCreateSchema)) input: RouteCreateInput, @Req() req: Request) {
    return this.routes.create(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Get('admin/routes/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async findOne(@Param('id') id: string) {
    return this.routes.findOne(id);
  }

  @ApiBearerAuth()
  @Patch('admin/routes/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(routeUpdateSchema)) input: RouteUpdateInput,
    @Req() req: Request,
  ) {
    return this.routes.update(id, input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Patch('admin/routes/:id/status')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(statusSchema)) body: z.infer<typeof statusSchema>,
    @Req() req: Request,
  ) {
    return this.routes.setStatus(id, body.status, user.id, requestMeta(req), body.cancelUpcomingSchedules ?? false);
  }

  @ApiBearerAuth()
  @Delete('admin/routes/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async archive(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query(zquery(archiveQuerySchema)) query: z.infer<typeof archiveQuerySchema>,
    @Req() req: Request,
  ) {
    return this.routes.archive(id, user.id, requestMeta(req), query.cancelUpcoming === 'true');
  }
}
