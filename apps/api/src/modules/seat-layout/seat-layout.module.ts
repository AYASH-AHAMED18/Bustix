import { Module } from '@nestjs/common';
import { SeatLayoutService } from './seat-layout.service';

@Module({
  providers: [SeatLayoutService],
  exports: [SeatLayoutService],
})
export class SeatLayoutModule {}
