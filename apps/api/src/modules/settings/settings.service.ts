import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { PublicSettingsDto, SettingsDto } from '@bustix/shared-types';
import type { SettingsUpdateInput } from '@bustix/validation';
import { PrismaService } from '../../database/prisma.service';
import { resolvePaymentConfig } from '../../common/payment-config';
import { AuditService } from '../audit/audit.service';

const SETTINGS_KEY = 'app_settings';

@Injectable()
export class SettingsService {
  private cache: { value: SettingsDto; expiresAt: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private defaults(): SettingsDto {
    const env = this.config;
    return {
      holdMinutes: Number(env.get('SEAT_HOLD_MINUTES') ?? 10),
      maxSeatsPerBooking: Number(env.get('MAX_SEATS_PER_BOOKING') ?? 6),
      bookingFee: Number(env.get('BOOKING_FEE') ?? 0),
      companyName: 'Bustix',
      supportEmail: 'support@bustix.lk',
      supportPhone: '+94 11 234 5678',
      journeyReminderHours: 24,
    };
  }

  async getSettings(force = false): Promise<SettingsDto> {
    if (!force && this.cache && this.cache.expiresAt > Date.now()) return this.cache.value;
    const defaults = this.defaults();
    let value = defaults;
    try {
      const row = await this.prisma.systemSetting.findUnique({ where: { key: SETTINGS_KEY } });
      if (row && row.value && typeof row.value === 'object') {
        value = { ...defaults, ...(row.value as Partial<SettingsDto>) };
      }
    } catch {
      value = defaults;
    }
    this.cache = { value, expiresAt: Date.now() + 5000 };
    return value;
  }

  async getPublicSettings(): Promise<PublicSettingsDto> {
    const settings = await this.getSettings();
    const payment = resolvePaymentConfig();
    return {
      companyName: settings.companyName,
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      holdMinutes: settings.holdMinutes,
      maxSeatsPerBooking: settings.maxSeatsPerBooking,
      bookingFee: settings.bookingFee,
      currency: 'LKR',
      paymentProvider: payment.provider,
      paymentMode: payment.mode,
    };
  }

  async update(input: SettingsUpdateInput, actorId: string, meta: { ip?: string | null; userAgent?: string | null }) {
    await this.prisma.systemSetting.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, value: input as unknown as Prisma.InputJsonValue },
      update: { value: input as unknown as Prisma.InputJsonValue },
    });
    this.cache = null;
    await this.audit.record({
      userId: actorId,
      action: 'settings.update',
      entity: 'SystemSetting',
      entityId: SETTINGS_KEY,
      metadata: { ...input },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return this.getSettings(true);
  }
}
