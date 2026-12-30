import { Module } from '@nestjs/common';
import { SeatLayoutModule } from '../seat-layout/seat-layout.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { BusesService } from './buses.service';
import { BusesController } from './buses.controller';

@Module({
  imports: [SeatLayoutModule, SchedulesModule],
  controllers: [BusesController],
  providers: [BusesService],
  exports: [BusesService],
})
export class BusesModule {}
