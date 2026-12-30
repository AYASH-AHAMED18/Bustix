import { Controller, Get, Module, MiddlewareConsumer, NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { PrismaModule } from './database/prisma.module';
import { RedisModule } from './database/redis.module';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './database/redis.service';
import { AuditModule } from './modules/audit/audit.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SettingsModule } from './modules/settings/settings.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { BusesModule } from './modules/buses/buses.module';
import { RoutesModule } from './modules/routes/routes.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { SeatLayoutModule } from './modules/seat-layout/seat-layout.module';
import { SeatInventoryModule } from './modules/seat-inventory/seat-inventory.module';
import { SeatLocksModule } from './modules/seat-locks/seat-locks.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ContactModule } from './modules/contact/contact.module';
import { JwtAuthGuard } from './common/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';
import { Public } from './common/auth.decorators';
import { SecurityMiddleware } from './common/security.middleware';
import { AllExceptionsFilter, TransformInterceptor } from './common/http';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  async health() {
    let database: 'up' | 'down' = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    return {
      status: database === 'up' ? 'ok' : 'degraded',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database,
      redis: this.redis.isAvailable ? 'up' : 'fallback',
      paymentProvider: process.env.PAYMENT_PROVIDER ?? 'sandbox',
    };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', '../../../.env'],
    }),
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60_000, limit: 300 },
      { name: 'burst', ttl: 1_000, limit: 20 },
    ]),
    PrismaModule,
    RedisModule,
    NotificationsModule,
    RealtimeModule,
    AuditModule,
    SettingsModule,
    AuthModule,
    UsersModule,
    BusesModule,
    RoutesModule,
    SchedulesModule,
    SeatLayoutModule,
    SeatInventoryModule,
    SeatLocksModule,
    PricingModule,
    BookingsModule,
    PaymentsModule,
    TicketsModule,
    JobsModule,
    ReportsModule,
    ContactModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(cookieParser(), SecurityMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}
