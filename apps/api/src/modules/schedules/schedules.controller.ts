import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import {
  scheduleCreateSchema,
  scheduleUpdateSchema,
  type ScheduleCreateInput,
  type ScheduleUpdateInput,
} from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import { todayColombo } from '../../common/time.util';
import { SchedulesService } from './schedules.service';

const searchQuerySchema = z.object({
  from: z.string().trim().min(1, 'Origin is required'),
  to: z.string().trim().min(1, 'Destination is required'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  passengers: z.coerce.number().int().min(1).max(10).default(1),
});

const adminListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  routeId: z.string().optional(),
  busId: z.string().optional(),
  status: z.enum(['SCHEDULED', 'CANCELLED', 'COMPLETED']).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  upcomingOnly: z.enum(['true', 'false']).optional(),
});

const cancelSchema = z.object({ reason: z.string().trim().max(300).optional() });

@ApiTags('schedules')
@Controller()
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Public()
  @Get('schedules/search')
  @ApiOperation({ summary: 'Search available schedules for a route and date' })
  async search(@Query(zquery(searchQuerySchema)) query: z.infer<typeof searchQuerySchema>) {
    if (query.date < todayColombo()) return [];
    return this.schedules.search({
      from: query.from,
      to: query.to,
      date: query.date,
      passengers: query.passengers,
    });
  }

  @Public()
  @Get('schedules/:id')
  async findOne(@Param('id') id: string) {
    return this.schedules.findOne(id);
  }

  @ApiBearerAuth()
  @Get('admin/schedules')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async listAdmin(@Query(zquery(adminListQuerySchema)) query: z.infer<typeof adminListQuerySchema>) {
    return this.schedules.listAdmin({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      routeId: query.routeId,
      busId: query.busId,
      status: query.status,
      from: query.from,
      to: query.to,
      upcomingOnly: query.upcomingOnly === 'true',
    });
  }

  @ApiBearerAuth()
  @Post('admin/schedules')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Create a schedule (optionally recurring), with automatic seat inventory' })
  async create(@CurrentUser() user: AuthUser, @Body(zbody(scheduleCreateSchema)) input: ScheduleCreateInput, @Req() req: Request) {
    return this.schedules.create(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Get('admin/schedules/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async adminFindOne(@Param('id') id: string) {
    return this.schedules.findOne(id);
  }

  @ApiBearerAuth()
  @Patch('admin/schedules/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(scheduleUpdateSchema)) input: ScheduleUpdateInput,
    @Req() req: Request,
  ) {
    return this.schedules.update(id, input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Post('admin/schedules/:id/cancel')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Cancel a schedule, refund confirmed bookings and release seats' })
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(cancelSchema)) body: z.infer<typeof cancelSchema>,
    @Req() req: Request,
  ) {
    return this.schedules.cancel(id, user.id, requestMeta(req), body.reason);
  }
}
