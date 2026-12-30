import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.decorators';
import { guestSessionFromRequest } from '../../common/guest.util';
import { SeatInventoryService } from './seat-inventory.service';

@ApiTags('seat-inventory')
@Controller()
export class SeatInventoryController {
  constructor(private readonly inventory: SeatInventoryService) {}

  @Public()
  @Get('schedules/:scheduleId/seats')
  async seatMap(@Param('scheduleId') scheduleId: string, @CurrentUser() user?: AuthUser, @Req() req?: Request) {
    return this.inventory.getSeatMap(scheduleId, user?.id, undefined, guestSessionFromRequest(req));
  }
}
