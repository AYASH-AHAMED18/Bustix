import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { z } from 'zod';
import type { BookingDto } from '@bustix/shared-types';
import {
  bookingCreateSchema,
  bookingLookupSchema,
  cancelBookingSchema,
  type BookingCreateInput,
  type BookingLookupInput,
} from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { guestTokenFromRequest, requireSeatHolder } from '../../common/guest.util';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import type { Paginated } from '../../common/http';
import { BookingsService } from './bookings.service';

const bookingStatusEnum = z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED']);
const paymentStatusEnum = z.enum(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'REFUND_PENDING', 'CANCELLED']);
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

const myListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  status: bookingStatusEnum.optional(),
  search: z.string().trim().max(100).optional(),
});

const adminListQuerySchema = myListQuerySchema.extend({
  scheduleId: z.string().trim().min(1).optional(),
  paymentStatus: paymentStatusEnum.optional(),
  dateFrom: dateString.optional(),
  dateTo: dateString.optional(),
});

@ApiTags('bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private readonly service: BookingsService) {}

  private actor(user: AuthUser | undefined, req: Request) {
    return user
      ? { id: user.id, role: user.role }
      : { role: 'CUSTOMER', guestToken: guestTokenFromRequest(req) };
  }

  @Public()
  @Post()
  async create(
    @CurrentUser() user: AuthUser | undefined,
    @Body(zbody(bookingCreateSchema)) body: BookingCreateInput,
    @Req() req: Request,
  ): Promise<BookingDto> {
    return this.service.create(requireSeatHolder(user, req), body, requestMeta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('lookup')
  async lookup(
    @Body(zbody(bookingLookupSchema)) body: BookingLookupInput,
  ): Promise<BookingDto> {
    return this.service.lookupGuest(body);
  }

  @Get()
  async listMine(
    @CurrentUser() user: AuthUser,
    @Query(zquery(myListQuerySchema)) query: z.infer<typeof myListQuerySchema>,
  ): Promise<Paginated<BookingDto>> {
    return this.service.listMine(user.id, query);
  }

  @Public()
  @Get('reference/:reference')
  async findByReference(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Param('reference') reference: string,
  ): Promise<BookingDto> {
    return this.service.findByReference(reference, this.actor(user, req));
  }

  @Public()
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Param('id') id: string,
  ): Promise<BookingDto> {
    return this.service.findOne(id, this.actor(user, req));
  }

  @Public()
  @Post(':id/cancel')
  async cancel(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id') id: string,
    @Body(zbody(cancelBookingSchema)) body: z.infer<typeof cancelBookingSchema>,
    @Req() req: Request,
  ): Promise<BookingDto> {
    return this.service.cancelBooking(id, this.actor(user, req), body.reason, requestMeta(req));
  }
}

@ApiTags('admin/bookings')
@ApiBearerAuth()
@Controller('admin/bookings')
export class AdminBookingsController {
  constructor(private readonly service: BookingsService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async list(
    @Query(zquery(adminListQuerySchema)) query: z.infer<typeof adminListQuerySchema>,
  ): Promise<Paginated<BookingDto>> {
    return this.service.listAdmin(query);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async findOne(@Param('id') id: string): Promise<BookingDto> {
    const booking = await this.service.findRawById(id);
    const { toBookingDto } = await import('./bookings.mapper');
    return toBookingDto(booking);
  }

  @Post(':id/cancel')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(cancelBookingSchema)) body: z.infer<typeof cancelBookingSchema>,
    @Req() req: Request,
  ): Promise<BookingDto> {
    return this.service.cancelBooking(id, { id: user.id, role: user.role, email: user.email }, body.reason, requestMeta(req));
  }
}
