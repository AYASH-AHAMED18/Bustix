import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import {
  fareUpsertSchema,
  promoCodeCreateSchema,
  promoCodeUpdateSchema,
  scheduleFareOverrideSchema,
  type FareUpsertInput,
  type PromoCodeCreateInput,
  type PromoCodeUpdateInput,
  type ScheduleFareOverrideInput,
} from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import { PricingService } from './pricing.service';

const faresQuerySchema = z.object({
  routeId: z.string().optional(),
  busType: z.enum(['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY']).optional(),
});
const overridesQuerySchema = z.object({ scheduleId: z.string().optional() });
const quoteQuerySchema = z.object({
  scheduleId: z.string().min(1),
  seatIds: z.string().optional(),
  promoCode: z.string().trim().max(20).optional(),
});
const validatePromoSchema = z.object({
  code: z.string().trim().min(1).max(20),
  amount: z.coerce.number().min(0),
});

@ApiTags('pricing')
@Controller()
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Public()
  @Post('pricing/promo/validate')
  async validatePromo(@Body(zbody(validatePromoSchema)) body: z.infer<typeof validatePromoSchema>) {
    const result = await this.pricing.validatePromo(body.code, body.amount);
    return {
      valid: result.valid,
      message: result.message,
      promoDiscount: result.promoDiscount,
      code: result.promo?.code ?? body.code.trim().toUpperCase(),
      discountPercent: result.promo ? Number(result.promo.discountPercent) : 0,
    };
  }

  @Public()
  @Get('pricing/quote')
  @ApiOperation({ summary: 'Calculate fare quote for a schedule and optional seats/promo' })
  async quote(@Query(zquery(quoteQuerySchema)) query: z.infer<typeof quoteQuerySchema>) {
    const seatIds = query.seatIds
      ? Array.from(new Set(query.seatIds.split(',').map((s) => s.trim()).filter(Boolean)))
      : undefined;
    const quote = await this.pricing.quote({
      scheduleId: query.scheduleId,
      seatIds: seatIds && seatIds.length > 0 ? seatIds : undefined,
      promoCode: query.promoCode || undefined,
      includeFee: true,
    });
    const { pricedSeats, ...dto } = quote;
    void pricedSeats;
    return dto;
  }

  @ApiBearerAuth()
  @Get('admin/fares')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async listFares(@Query(zquery(faresQuerySchema)) query: z.infer<typeof faresQuerySchema>) {
    return this.pricing.listFares({ routeId: query.routeId, busType: query.busType });
  }

  @ApiBearerAuth()
  @Put('admin/fares')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async upsertFare(@CurrentUser() user: AuthUser, @Body(zbody(fareUpsertSchema)) input: FareUpsertInput, @Req() req: Request) {
    return this.pricing.upsertFare(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Delete('admin/fares/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async deleteFare(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.pricing.deleteFare(id, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Get('admin/schedule-fares')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async listOverrides(@Query(zquery(overridesQuerySchema)) query: z.infer<typeof overridesQuerySchema>) {
    return this.pricing.listOverrides(query.scheduleId);
  }

  @ApiBearerAuth()
  @Put('admin/schedule-fares')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async upsertOverride(
    @CurrentUser() user: AuthUser,
    @Body(zbody(scheduleFareOverrideSchema)) input: ScheduleFareOverrideInput,
    @Req() req: Request,
  ) {
    return this.pricing.upsertOverride(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Delete('admin/schedule-fares/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async deleteOverride(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.pricing.deleteOverride(id, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Get('admin/promo-codes')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async listPromos() {
    return this.pricing.listPromos();
  }

  @ApiBearerAuth()
  @Post('admin/promo-codes')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async createPromo(@CurrentUser() user: AuthUser, @Body(zbody(promoCodeCreateSchema)) input: PromoCodeCreateInput, @Req() req: Request) {
    return this.pricing.createPromo(input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Patch('admin/promo-codes/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async updatePromo(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(promoCodeUpdateSchema)) input: PromoCodeUpdateInput,
    @Req() req: Request,
  ) {
    return this.pricing.updatePromo(id, input, user.id, requestMeta(req));
  }

  @ApiBearerAuth()
  @Delete('admin/promo-codes/:id')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  async deletePromo(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.pricing.deletePromo(id, user.id, requestMeta(req));
  }
}
