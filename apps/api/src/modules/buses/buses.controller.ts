import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import {
  busCreateSchema,
  busUpdateSchema,
  seatLayoutPreviewSchema,
  type BusCreateInput,
  type BusUpdateInput,
  type SeatLayoutPreviewInput,
} from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import { BusesService } from './buses.service';
import { SeatLayoutService } from '../seat-layout/seat-layout.service';
import { SchedulesService } from '../schedules/schedules.service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
  busType: z.enum(['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY']).optional(),
});
const featuredQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(12).default(6) });
const statusSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']),
  cancelUpcomingSchedules: z.boolean().optional(),
});
const archiveQuerySchema = z.object({ cancelUpcoming: z.enum(['true', 'false']).optional() });

@ApiTags('buses')
@Controller()
export class BusesController {
  constructor(
    private readonly buses: BusesService,
    private readonly seatLayout: SeatLayoutService,
    private readonly schedules: SchedulesService,
  ) {}

  @Public()
  @Get('buses/featured')
  async featured(@Query(zquery(featuredQuerySchema)) query: z.infer<typeof featuredQuerySchema>) {
    return this.buses.listFeatured(query.limit);
  }

  @Public()
  @Get('buses/:id')
  async findOnePublic(@Param('id') id: string) {
    return this.buses.findOnePublic(id);
  }

  @Public()
  @Get('buses/:id/upcoming')
  async upcoming(@Param('id') id: string) {
    const result = await this.schedules.listAdmin({ page: 1, pageSize: 8, busId: id, status: 'SCHEDULED', upcomingOnly: true });
    return result.items;
  }

  @ApiBearerAuth()
  @Get('admin/buses')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async listAdmin(@Query(zquery(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    return this.buses.listAdmin(query);
  }

  @ApiBearerAuth()
  @Get('admin/buses/amenities')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async amenities() {
    return this.buses.listAmenities();
  }

  @ApiBearerAuth()
  @Post('admin/buses/seat-layout/preview')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'Preview an automatically generated seat layout and capacity-change impact' })
  async previewLayout(@Body(zbody(seatLayoutPreviewSchema)) input: SeatLayoutPreviewInput) {
    return this.seatLayout.preview({
      totalSeats: input.totalSeats,
      busType: input.busType as 'NORMAL' | 'SEMI_LUXURY' | 'LUXURY' | 'AC_SEMI_LUXURY' | 'AC_LUXURY',
      seatingTemplate: input.seatingTemplate as 'STANDARD_2_2' | 'LUXURY_2_1' | undefined,
      busId: input.busId,
    });
  }

  @ApiBearerAuth()
  @Post('admin/buses')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async create(@CurrentUser() user: AuthUser, @Body(zbody(busCreateSchema)) input: BusCreateInput, @Req() req: Request) {
    return this.buses.create(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Get('admin/buses/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async findOneAdmin(@Param('id') id: string) {
    return this.buses.findOneAdmin(id);
  }

  @ApiBearerAuth()
  @Patch('admin/buses/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(busUpdateSchema)) input: BusUpdateInput,
    @Req() req: Request,
  ) {
    return this.buses.update(id, input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Patch('admin/buses/:id/status')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(statusSchema)) body: z.infer<typeof statusSchema>,
    @Req() req: Request,
  ) {
    return this.buses.setStatus(id, body.status, user.id, requestMeta(req), body.cancelUpcomingSchedules ?? false);
  }

  @ApiBearerAuth()
  @Delete('admin/buses/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async archive(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query(zquery(archiveQuerySchema)) query: z.infer<typeof archiveQuerySchema>,
    @Req() req: Request,
  ) {
    return this.buses.archive(id, user.id, requestMeta(req), query.cancelUpcoming === 'true');
  }
}
