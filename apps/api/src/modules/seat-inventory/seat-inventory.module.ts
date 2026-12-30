import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module';
import { SeatLayoutModule } from '../seat-layout/seat-layout.module';
import { SeatInventoryService } from './seat-inventory.service';
import { SeatInventoryController } from './seat-inventory.controller';

@Module({
  imports: [PricingModule, SeatLayoutModule],
  controllers: [SeatInventoryController],
  providers: [SeatInventoryService],
  exports: [SeatInventoryService],
})
export class SeatInventoryModule {}
