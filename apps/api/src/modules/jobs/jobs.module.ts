import { Module } from '@nestjs/common';
import { SeatLocksModule } from '../seat-locks/seat-locks.module';
import { BookingsModule } from '../bookings/bookings.module';
import { SchedulesModule } from '../schedules/schedules.module';
import { SettingsModule } from '../settings/settings.module';
import { JobsService } from './jobs.service';

@Module({
  imports: [SeatLocksModule, BookingsModule, SchedulesModule, SettingsModule],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
