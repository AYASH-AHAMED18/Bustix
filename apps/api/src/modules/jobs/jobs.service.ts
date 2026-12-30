import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { SeatLocksService } from '../seat-locks/seat-locks.service';
import { BookingsService } from '../bookings/bookings.service';
import { SchedulesService } from '../schedules/schedules.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { formatColomboDateTime } from '../../common/time.util';

const MAINTENANCE_INTERVAL_MS = 20_000;
const REMINDER_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobsService.name);
  private maintenanceTimer: NodeJS.Timeout | null = null;
  private reminderTimer: NodeJS.Timeout | null = null;
  private running = false;
  private lastReminderRunAt = 0;
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private workerConnection: Redis | null = null;
  private queueConnection: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly seatLocks: SeatLocksService,
    private readonly bookings: BookingsService,
    private readonly schedules: SchedulesService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onApplicationBootstrap(): void {
    this.maintenanceTimer = setInterval(() => {
      void this.runMaintenance();
    }, MAINTENANCE_INTERVAL_MS);
    this.maintenanceTimer.unref?.();

    this.reminderTimer = setInterval(() => {
      void this.runReminders();
    }, REMINDER_INTERVAL_MS);
    this.reminderTimer.unref?.();

    void this.setupBullMq();
    // Kick off an initial pass shortly after boot (also catches up after downtime).
    setTimeout(() => void this.runMaintenance(), 3_000).unref?.();
    setTimeout(() => void this.runReminders(), 6_000).unref?.();
  }

  private async setupBullMq(): Promise<void> {
    try {
      const queueConnection = this.redis.createBullConnection();
      const workerConnection = this.redis.createBullConnection();
      if (!queueConnection || !workerConnection) return;
      this.queueConnection = queueConnection;
      this.workerConnection = workerConnection;
      this.queue = new Queue('bustix-maintenance', { connection: queueConnection });
      this.worker = new Worker(
        'bustix-maintenance',
        async (job) => {
          if (job.name === 'reminders') {
            await this.runReminders();
            return { ok: true };
          }
          await this.runMaintenance();
          return { ok: true };
        },
        { connection: workerConnection, concurrency: 1 },
      );
      this.worker.on('failed', (job, error) => {
        this.logger.warn(`BullMQ job ${job?.name ?? 'unknown'} failed: ${error.message}`);
      });
      await this.queue.add('maintenance', { source: 'scheduler' }, {
        repeat: { every: MAINTENANCE_INTERVAL_MS },
        jobId: 'bustix-maintenance-repeat',
        removeOnComplete: 20,
        removeOnFail: 20,
      });
      await this.queue.add('reminders', { source: 'scheduler' }, {
        repeat: { every: REMINDER_INTERVAL_MS },
        jobId: 'bustix-reminders-repeat',
        removeOnComplete: 20,
        removeOnFail: 20,
      });
      this.logger.log('BullMQ maintenance scheduler active');
    } catch (error) {
      this.logger.warn(`BullMQ unavailable, using interval scheduler only: ${(error as Error).message}`);
      await this.closeBullMq();
    }
  }

  private async closeBullMq(): Promise<void> {
    const closers: Promise<unknown>[] = [];
    if (this.worker) closers.push(this.worker.close().catch(() => undefined));
    if (this.queue) closers.push(this.queue.close().catch(() => undefined));
    await Promise.all(closers);
    for (const conn of [this.workerConnection, this.queueConnection]) {
      if (conn) {
        try {
          conn.disconnect();
        } catch {
          // ignore
        }
      }
    }
    this.worker = null;
    this.queue = null;
    this.workerConnection = null;
    this.queueConnection = null;
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.maintenanceTimer) clearInterval(this.maintenanceTimer);
    if (this.reminderTimer) clearInterval(this.reminderTimer);
    await this.closeBullMq();
  }

  /** Runs hold expiry, pending-booking expiry and schedule completion. */
  async runMaintenance(): Promise<{ holds: number; expiredBookings: number; completedSchedules: number } | null> {
    if (this.running) return null;
    this.running = true;
    const lockKey = 'bustix:maintenance:lock';
    const client = this.redis.getClient();
    let lockHeld = false;
    try {
      if (client) {
        const result = await client.set(lockKey, `${process.pid}`, 'PX', 25_000, 'NX');
        if (!result) return null;
        lockHeld = true;
      }
      const holds = await this.seatLocks.releaseExpiredHolds().catch((error) => {
        this.logger.warn(`Hold expiry sweep failed: ${(error as Error).message}`);
        return { releasedSeats: 0 };
      });
      const expiredBookings = await this.bookings.expirePendingBookings().catch((error) => {
        this.logger.warn(`Booking expiry sweep failed: ${(error as Error).message}`);
        return { expired: 0, releasedSeats: 0 };
      });
      const completedSchedules = await this.schedules.completePastSchedules().catch((error) => {
        this.logger.warn(`Schedule completion sweep failed: ${(error as Error).message}`);
        return 0;
      });
      if (holds.releasedSeats > 0 || expiredBookings.expired > 0 || completedSchedules > 0) {
        this.logger.log(
          `Maintenance: released ${holds.releasedSeats} expired hold seat(s), expired ${expiredBookings.expired} booking(s), completed ${completedSchedules} schedule(s)`,
        );
      }
      return { holds: holds.releasedSeats, expiredBookings: expiredBookings.expired, completedSchedules };
    } finally {
      if (lockHeld && client) {
        await client.del(lockKey).catch(() => undefined);
      }
      this.running = false;
    }
  }

  /** Sends one reminder per confirmed booking shortly before departure. */
  async runReminders(): Promise<{ sent: number }> {
    if (Date.now() - this.lastReminderRunAt < 60_000) return { sent: 0 };
    this.lastReminderRunAt = Date.now();
    try {
      const settings = await this.settings.getSettings();
      const hours = Math.max(1, settings.journeyReminderHours ?? 6);
      const now = new Date();
      const until = new Date(now.getTime() + hours * 3_600_000);
      const schedules = await this.prisma.schedule.findMany({
        where: { status: 'SCHEDULED', departAt: { gt: now, lte: until } },
        include: {
          route: true,
          bus: { select: { name: true, registrationNumber: true } },
          bookings: { where: { status: 'CONFIRMED' }, select: { id: true, userId: true, reference: true } },
        },
      });
      if (schedules.length === 0) return { sent: 0 };
      const scheduleIds = schedules.map((s) => s.id);
      const userIds = Array.from(
        new Set(schedules.flatMap((s) => s.bookings.map((b) => b.userId)).filter((id): id is string => Boolean(id))),
      );
      if (userIds.length === 0) return { sent: 0 };
      const existing = await this.prisma.notification.findMany({
        where: {
          type: 'JOURNEY_REMINDER',
          userId: { in: userIds },
          createdAt: { gte: new Date(now.getTime() - 72 * 3_600_000) },
        },
        select: { userId: true, data: true },
      });
      const already = new Set<string>();
      for (const n of existing) {
        const data = n.data as { scheduleId?: string; bookingId?: string } | null;
        if (data?.bookingId) already.add(data.bookingId);
        else if (data?.scheduleId) already.add(`${n.userId}:${data.scheduleId}`);
      }
      const webOrigin = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');
      let sent = 0;
      for (const schedule of schedules) {
        for (const booking of schedule.bookings) {
          if (!booking.userId) continue;
          if (already.has(booking.id) || already.has(`${booking.userId}:${schedule.id}`)) continue;
          const departure = formatColomboDateTime(schedule.departAt);
          try {
            await this.notifications.create({
              userId: booking.userId,
              type: 'JOURNEY_REMINDER',
              title: 'Your journey is coming up',
              message: `Reminder: your bus ${schedule.bus.name} (${schedule.bus.registrationNumber}) from ${schedule.route.origin} to ${schedule.route.destination} departs on ${departure}. Booking ${booking.reference}. Please arrive at the boarding point 30 minutes early and keep your e-ticket ready.`,
              data: { scheduleId: schedule.id, bookingId: booking.id, reference: booking.reference },
              emailCta: { label: 'View booking & ticket', url: `${webOrigin}/my-bookings/${booking.id}` },
            });
            this.realtime.emitBookingUpdate(booking.userId, {
              bookingId: booking.id,
              reference: booking.reference,
              reminder: true,
              message: `Journey reminder: ${schedule.route.origin} → ${schedule.route.destination} on ${departure}`,
            });
            sent += 1;
          } catch (error) {
            this.logger.warn(`Reminder failed for booking ${booking.reference}: ${(error as Error).message}`);
          }
        }
      }
      if (sent > 0) this.logger.log(`Sent ${sent} journey reminder(s)`);
      return { sent };
    } catch (error) {
      this.logger.warn(`Journey reminder sweep failed: ${(error as Error).message}`);
      return { sent: 0 };
    }
  }
}
