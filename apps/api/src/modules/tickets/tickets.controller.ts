import { Body, Controller, Get, Header, Param, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { TicketDto, TicketVerificationDto } from '@bustix/shared-types';
import { ticketVerifySchema, type TicketVerifyInput } from '@bustix/validation';
import { CurrentUser, Public, Roles, type AuthUser } from '../../common/auth.decorators';
import { guestTokenFromRequest } from '../../common/guest.util';
import { zbody } from '../../common/zod.pipe';
import { TicketsService } from './tickets.service';

@ApiTags('tickets')
@ApiBearerAuth()
@Controller('tickets')
export class TicketsController {
  constructor(private readonly service: TicketsService) {}

  private actor(user: AuthUser | undefined, req: Request) {
    return user ? { id: user.id, role: user.role } : { role: 'CUSTOMER', guestToken: guestTokenFromRequest(req) };
  }

  @Public()
  @Get('booking/:bookingId')
  async getForBooking(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Param('bookingId') bookingId: string,
  ): Promise<TicketDto> {
    return this.service.getTicketForBooking(bookingId, this.actor(user, req));
  }

  @Public()
  @Get('booking/:bookingId/pdf')
  @Header('Content-Type', 'application/pdf')
  async getPdf(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Param('bookingId') bookingId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, filename } = await this.service.getTicketPdf(bookingId, this.actor(user, req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  }

  @Post('verify')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF')
  async verify(@CurrentUser() user: AuthUser, @Body(zbody(ticketVerifySchema)) body: TicketVerifyInput): Promise<TicketVerificationDto> {
    return this.service.verify(body.code, { id: user.id, role: user.role });
  }
}
