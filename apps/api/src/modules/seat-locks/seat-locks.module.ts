import { Module } from '@nestjs/common';
import { SeatLocksService } from './seat-locks.service';
import { SeatLocksController } from './seat-locks.controller';

@Module({
  controllers: [SeatLocksController],
  providers: [SeatLocksService],
  exports: [SeatLocksService],
})
export class SeatLocksModule {}
