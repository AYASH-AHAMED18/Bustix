import { Body, Controller, Delete, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { holdSeatsSchema, releaseSeatsSchema, type HoldSeatsInput, type ReleaseSeatsInput } from '@bustix/validation';
import { CurrentUser, Public, type AuthUser } from '../../common/auth.decorators';
import { requireSeatHolder } from '../../common/guest.util';
import { zbody, zquery } from '../../common/zod.pipe';
import { SeatLocksService } from './seat-locks.service';

const listMineSchema = z.object({ scheduleId: z.string().min(1) });

@ApiTags('seat-locks')
@ApiBearerAuth()
@Controller('seat-locks')
export class SeatLocksController {
  constructor(private readonly locks: SeatLocksService) {}

  @Public()
  @Post('hold')
  @HttpCode(200)
  async hold(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Body(zbody(holdSeatsSchema)) input: HoldSeatsInput,
  ) {
    return this.locks.holdSeats(requireSeatHolder(user, req), input);
  }

  @Public()
  @Post('release')
  @HttpCode(200)
  async release(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Body(zbody(releaseSeatsSchema)) input: ReleaseSeatsInput,
  ) {
    return this.locks.releaseSeats(requireSeatHolder(user, req), input);
  }

  @Public()
  @Delete('hold')
  @HttpCode(200)
  async releaseViaDelete(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Body(zbody(releaseSeatsSchema)) input: ReleaseSeatsInput,
  ) {
    return this.locks.releaseSeats(requireSeatHolder(user, req), input);
  }

  @Public()
  @Get('mine')
  async mine(
    @CurrentUser() user: AuthUser | undefined,
    @Req() req: Request,
    @Query(zquery(listMineSchema)) query: z.infer<typeof listMineSchema>,
  ) {
    return this.locks.listMine(requireSeatHolder(user, req), query.scheduleId);
  }
}
