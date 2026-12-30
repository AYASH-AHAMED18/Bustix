import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Paginated } from '../../common/http';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { zbody, zquery } from '../../common/zod.pipe';
import { requestMeta } from '../../common/request-meta';
import { guestTokenFromRequest } from '../../common/guest.util';
import { resolvePaymentConfig } from '../../common/payment-config';
import { sandboxPaymentCompleteSchema, paymentInitiateSchema, refundSchema, type PaymentInitiateInput } from '@bustix/validation';
import { PaymentsService, type AdminPaymentDto, type InitiatePaymentResult, type PaymentStatusResult } from './payments.service';

const adminListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'REFUND_PENDING', 'CANCELLED']).optional(),
  provider: z.enum(['PAYHERE', 'SANDBOX']).optional(),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  private actor(user: AuthUser | undefined, req: Request) {
    return user ? { id: user.id, role: user.role } : { role: 'CUSTOMER', guestToken: guestTokenFromRequest(req) };
  }

  @Public()
  @Get('config')
  config() {
    const config = resolvePaymentConfig();
    return {
      provider: config.provider,
      mode: config.mode,
      sandbox: config.provider === 'SANDBOX',
      sandboxTtlMinutes: config.sandboxTtlMinutes,
    };
  }

  @Public()
  @ApiBearerAuth()
  @Post('initiate')
  @HttpCode(200)
  async initiate(
    @CurrentUser() user: AuthUser | undefined,
    @Body(zbody(paymentInitiateSchema)) body: PaymentInitiateInput,
    @Req() req: Request,
  ): Promise<InitiatePaymentResult> {
    return this.service.initiate(this.actor(user, req), body.bookingId, requestMeta(req));
  }

  @Public()
  @ApiBearerAuth()
  @Get(':id/status')
  async status(@CurrentUser() user: AuthUser | undefined, @Param('id') id: string, @Req() req: Request): Promise<PaymentStatusResult> {
    return this.service.getStatus(this.actor(user, req), id);
  }

  @Public()
  @ApiBearerAuth()
  @Post(':id/sandbox-complete')
  @HttpCode(200)
  async sandboxComplete(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id') id: string,
    @Body(zbody(sandboxPaymentCompleteSchema)) body: z.infer<typeof sandboxPaymentCompleteSchema>,
    @Req() req: Request,
  ): Promise<PaymentStatusResult> {
    return this.service.sandboxComplete(this.actor(user, req), id, body.outcome, requestMeta(req));
  }

  @Public()
  @Post('webhook/:provider')
  @HttpCode(200)
  async webhook(@Param('provider') provider: string, @Body() body: Record<string, unknown>, @Req() req: Request) {
    return this.service.handleWebhook(provider, body ?? {}, req.headers, requestMeta(req));
  }

  @Public()
  @Get('payhere/return')
  @ApiExcludeEndpoint()
  async payhereReturn(@Query() query: Record<string, unknown>, @Res() res: Response): Promise<void> {
    const url = await this.service.handlePayHereReturn(query);
    res.redirect(302, url);
  }
}

@ApiTags('admin/payments')
@ApiBearerAuth()
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly service: PaymentsService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async list(@Query(zquery(adminListQuerySchema)) query: z.infer<typeof adminListQuerySchema>): Promise<Paginated<AdminPaymentDto>> {
    return this.service.adminList(query);
  }

  @Post(':id/refund')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  async refund(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(zbody(refundSchema)) body: z.infer<typeof refundSchema>,
    @Req() req: Request,
  ) {
    return this.service.adminRefund(id, body.reason, { id: user.id, role: user.role, email: user.email }, requestMeta(req));
  }

  @Post(':id/mark-refunded')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(200)
  async markRefunded(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    await this.service.markRefundSettled(id, { id: user.id, role: user.role, email: user.email }, requestMeta(req));
    return { message: 'Refund marked as settled' };
  }
}
