import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { SchedulesService } from './schedules.service';
import { ScheduleCancellationService } from './schedule-cancellation.service';
import { SchedulesController } from './schedules.controller';

@Module({
  imports: [PricingModule],
  controllers: [SchedulesController],
  providers: [SchedulesService, ScheduleCancellationService],
  exports: [SchedulesService, ScheduleCancellationService],
})
export class SchedulesModule {}
