import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  BookingDto,
  DashboardOverviewDto,
  PaymentStatus,
  ReportSummaryDto,
  ScheduleDto,
} from '@bustix/shared-types';
import { PrismaService } from '../../database/prisma.service';
import { AppError } from '../../common/http';
import { toCsv } from '../../common/pagination.util';
import { roundMoney, toNumber } from '../../common/money.util';
import { addDaysToDateString, colomboDayRange, formatColomboDateTime, toColomboDate } from '../../common/time.util';
import { bookingInclude, toBookingDto } from '../bookings/bookings.mapper';
import { scheduleDetailsInclude, toScheduleDto, type ScheduleWithDetails } from '../schedules/schedules.mapper';

interface DailyBucket {
  date: string;
  bookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  passengers: number;
  revenue: number;
}

interface RouteAgg {
  routeId: string;
  routeName: string;
  origin: string;
  destination: string;
  bookings: number;
  passengers: number;
  revenue: number;
}

interface BusOccupancyRow {
  busId: string;
  name: string;
  registrationNumber: string;
  totalSeats: number;
  seatsSold: number;
  capacity: number;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(): Promise<DashboardOverviewDto> {
    const now = new Date();
    const today = toColomboDate(now);
    const todayRange = colomboDayRange(today);

    const [
      totalBuses,
      activeBuses,
      totalRoutes,
      activeSchedules,
      todaysBookings,
      confirmedAgg,
      totalCustomers,
      pendingBookings,
      cancelledBookings,
      paymentAgg,
      todayInventoryGrouped,
      recentRows,
      upcomingRows,
      popularRoutesRows,
      busRows,
    ] = await Promise.all([
      this.prisma.bus.count(),
      this.prisma.bus.count({ where: { status: 'ACTIVE' } }),
      this.prisma.route.count({ where: { status: { not: 'ARCHIVED' } } }),
      this.prisma.schedule.count({ where: { status: 'SCHEDULED', departAt: { gte: now } } }),
      this.prisma.booking.count({ where: { createdAt: { gte: todayRange.start, lte: todayRange.end } } }),
      this.prisma.booking.aggregate({ where: { status: 'CONFIRMED' }, _sum: { seatsCount: true } }),
      this.prisma.user.count({ where: { role: { name: 'CUSTOMER' } } }),
      this.prisma.booking.count({ where: { status: 'PENDING' } }),
      this.prisma.booking.count({ where: { status: 'CANCELLED' } }),
      this.prisma.payment.aggregate({ where: { status: { in: ['SUCCESS', 'REFUNDED', 'REFUND_PENDING'] } }, _sum: { amount: true } }),
      this.prisma.scheduleSeat.groupBy({
        by: ['status'],
        where: { schedule: { status: 'SCHEDULED', departAt: { gte: todayRange.start, lte: todayRange.end } }, seat: { isActive: true } },
        _count: { _all: true },
      }),
      this.prisma.booking.findMany({ include: bookingInclude, orderBy: { createdAt: 'desc' }, take: 8 }),
      this.prisma.schedule.findMany({
        where: { status: 'SCHEDULED', departAt: { gte: now } },
        include: scheduleDetailsInclude,
        orderBy: { departAt: 'asc' },
        take: 6,
      }),
      this.popularRoutes(),
      this.busOccupancyAllTime(),
    ]);

    let totalToday = 0;
    let availableToday = 0;
    let bookedToday = 0;
    for (const row of todayInventoryGrouped) {
      const count = row._count._all;
      totalToday += count;
      if (row.status === 'AVAILABLE') availableToday += count;
      if (row.status === 'BOOKED') bookedToday += count;
    }
    const occupancyRate = totalToday > 0 ? roundMoney((bookedToday / totalToday) * 100) : 0;

    const trendStartDate = addDaysToDateString(today, -13);
    const trendStart = colomboDayRange(trendStartDate).start;
    const trendBookings = await this.prisma.booking.findMany({
      where: { createdAt: { gte: trendStart, lte: todayRange.end } },
      select: { createdAt: true, status: true, totalAmount: true },
    });
    const trendMap = new Map<string, { bookings: number; revenue: number }>();
    for (let i = 0; i < 14; i += 1) trendMap.set(addDaysToDateString(trendStartDate, i), { bookings: 0, revenue: 0 });
    for (const b of trendBookings) {
      const key = toColomboDate(b.createdAt);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      bucket.bookings += 1;
      if (b.status === 'CONFIRMED') bucket.revenue += toNumber(b.totalAmount);
    }
    const bookingTrend = Array.from(trendMap.entries()).map(([date, v]) => ({ date, bookings: v.bookings, revenue: roundMoney(v.revenue) }));

    const seatMap = await this.scheduleSeatSummaries(upcomingRows.map((s) => s.id));
    const upcomingDepartures: ScheduleDto[] = upcomingRows.map((schedule) => {
      const summary = seatMap.get(schedule.id) ?? { total: 0, available: 0, booked: 0 };
      return toScheduleDto(schedule as ScheduleWithDetails, {
        totalSeats: summary.total,
        availableSeats: summary.available,
        bookedSeats: summary.booked,
      });
    });

    return {
      totalBuses,
      activeBuses,
      totalRoutes,
      activeSchedules,
      todaysBookings,
      totalPassengers: confirmedAgg._sum.seatsCount ?? 0,
      availableSeatsToday: availableToday,
      occupancyRate,
      totalRevenue: roundMoney(toNumber(paymentAgg._sum.amount)),
      totalCustomers,
      pendingBookings,
      cancelledBookings,
      bookingTrend,
      recentBookings: recentRows.map((r) => toBookingDto(r) as BookingDto),
      upcomingDepartures,
      popularRoutes: popularRoutesRows,
      busOccupancy: busRows.map((b) => ({
        busId: b.busId,
        name: b.name,
        registrationNumber: b.registrationNumber,
        totalSeats: b.totalSeats,
        seatsSold: b.seatsSold,
        occupancyRate: b.capacity > 0 ? roundMoney((b.seatsSold / b.capacity) * 100) : 0,
      })),
    };
  }

  private async scheduleSeatSummaries(scheduleIds: string[]): Promise<Map<string, { total: number; available: number; booked: number }>> {
    const map = new Map<string, { total: number; available: number; booked: number }>();
    if (scheduleIds.length === 0) return map;
    const grouped = await this.prisma.scheduleSeat.groupBy({
      by: ['scheduleId', 'status'],
      where: { scheduleId: { in: scheduleIds }, seat: { isActive: true } },
      _count: { _all: true },
    });
    for (const row of grouped) {
      const entry = map.get(row.scheduleId) ?? { total: 0, available: 0, booked: 0 };
      entry.total += row._count._all;
      if (row.status === 'AVAILABLE') entry.available += row._count._all;
      if (row.status === 'BOOKED') entry.booked += row._count._all;
      map.set(row.scheduleId, entry);
    }
    return map;
  }

  private async popularRoutes(): Promise<RouteAgg[]> {
    const rows = await this.prisma.$queryRaw<RouteAgg[]>`
      SELECT r.id AS "routeId", r.name AS "routeName", r.origin, r.destination,
             COUNT(b.id)::int AS bookings,
             COALESCE(SUM(b."totalAmount"), 0)::float8 AS revenue
      FROM "Booking" b
      JOIN "Schedule" s ON s.id = b."scheduleId"
      JOIN "Route" r ON r.id = s."routeId"
      WHERE b.status = 'CONFIRMED'
      GROUP BY r.id, r.name, r.origin, r.destination
      ORDER BY revenue DESC
      LIMIT 5`;
    return rows.map((r) => ({
      routeId: r.routeId,
      routeName: r.routeName,
      origin: r.origin,
      destination: r.destination,
      bookings: Number(r.bookings),
      passengers: Number(r.bookings),
      revenue: roundMoney(Number(r.revenue)),
    }));
  }

  private async busOccupancyAllTime(): Promise<BusOccupancyRow[]> {
    return this.prisma.$queryRaw<BusOccupancyRow[]>`
      SELECT b.id AS "busId", b.name, b."registrationNumber", b."totalSeats",
        COALESCE((SELECT SUM(bk."seatsCount") FROM "Booking" bk JOIN "Schedule" s2 ON s2.id = bk."scheduleId"
                  WHERE s2."busId" = b.id AND bk.status = 'CONFIRMED'), 0)::int AS "seatsSold",
        COALESCE((SELECT COUNT(*) FROM "ScheduleSeat" ss JOIN "Schedule" s3 ON s3.id = ss."scheduleId"
                  WHERE s3."busId" = b.id AND s3.status <> 'CANCELLED'), 0)::int AS capacity
      FROM "Bus" b
      WHERE b.status <> 'ARCHIVED'
      ORDER BY "seatsSold" DESC
      LIMIT 6`;
  }

  private resolveRange(from?: string, to?: string): { from: string; to: string } {
    const today = toColomboDate(new Date());
    const resolvedTo = to ?? today;
    const resolvedFrom = from ?? addDaysToDateString(resolvedTo, -29);
    if (resolvedFrom > resolvedTo) throw new AppError('INVALID_DATE_RANGE', 'The start date must be before the end date', 400);
    const maxDays = 370;
    let span = 0;
    let cursor = resolvedFrom;
    while (cursor <= resolvedTo && span <= maxDays) {
      span += 1;
      cursor = addDaysToDateString(cursor, 1);
    }
    if (span > maxDays) throw new AppError('DATE_RANGE_TOO_LARGE', 'Please choose a range of one year or less', 400);
    return { from: resolvedFrom, to: resolvedTo };
  }

  async summary(fromInput?: string, toInput?: string): Promise<ReportSummaryDto> {
    const { from, to } = this.resolveRange(fromInput, toInput);
    const rangeStart = colomboDayRange(from).start;
    const rangeEnd = colomboDayRange(to).end;

    const [bookings, paymentGroups, busRows] = await Promise.all([
      this.prisma.booking.findMany({
        where: { createdAt: { gte: rangeStart, lte: rangeEnd } },
        select: {
          id: true,
          status: true,
          seatsCount: true,
          totalAmount: true,
          refundAmount: true,
          createdAt: true,
          schedule: { select: { routeId: true, route: { select: { id: true, name: true, origin: true, destination: true } } } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.payment.groupBy({
        by: ['provider', 'status'],
        where: { createdAt: { gte: rangeStart, lte: rangeEnd } },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      this.busOccupancyInRange(rangeStart, rangeEnd),
    ]);

    const dailyMap = new Map<string, DailyBucket>();
    let cursor = from;
    while (cursor <= to) {
      dailyMap.set(cursor, { date: cursor, bookings: 0, confirmedBookings: 0, cancelledBookings: 0, passengers: 0, revenue: 0 });
      cursor = addDaysToDateString(cursor, 1);
    }
    const weeklyMap = new Map<string, { week: string; bookings: number; revenue: number }>();
    const monthlyMap = new Map<string, { month: string; bookings: number; revenue: number }>();
    const routeMap = new Map<string, RouteAgg>();

    let confirmedBookings = 0;
    let cancelledBookings = 0;
    let passengers = 0;
    let revenue = 0;
    let refunds = 0;

    for (const b of bookings) {
      const day = toColomboDate(b.createdAt);
      const amount = toNumber(b.totalAmount);
      const refund = toNumber(b.refundAmount);
      const isConfirmed = b.status === 'CONFIRMED';
      const isCancelled = b.status === 'CANCELLED';
      if (isConfirmed) {
        confirmedBookings += 1;
        passengers += b.seatsCount;
        revenue += amount;
      }
      if (isCancelled) {
        cancelledBookings += 1;
        refunds += refund;
      }

      const dayBucket = dailyMap.get(day);
      if (dayBucket) {
        dayBucket.bookings += 1;
        if (isConfirmed) {
          dayBucket.confirmedBookings += 1;
          dayBucket.passengers += b.seatsCount;
          dayBucket.revenue += amount;
        }
        if (isCancelled) dayBucket.cancelledBookings += 1;
      }
      const weekKey = this.weekStart(day);
      const weekBucket = weeklyMap.get(weekKey) ?? { week: weekKey, bookings: 0, revenue: 0 };
      weekBucket.bookings += 1;
      if (isConfirmed) weekBucket.revenue += amount;
      weeklyMap.set(weekKey, weekBucket);
      const monthKey = day.slice(0, 7);
      const monthBucket = monthlyMap.get(monthKey) ?? { month: monthKey, bookings: 0, revenue: 0 };
      monthBucket.bookings += 1;
      if (isConfirmed) monthBucket.revenue += amount;
      monthlyMap.set(monthKey, monthBucket);

      if (isConfirmed) {
        const route = b.schedule.route;
        const routeEntry =
          routeMap.get(route.id) ??
          ({ routeId: route.id, routeName: route.name, origin: route.origin, destination: route.destination, bookings: 0, passengers: 0, revenue: 0 } as RouteAgg);
        routeEntry.bookings += 1;
        routeEntry.passengers += b.seatsCount;
        routeEntry.revenue += amount;
        routeMap.set(route.id, routeEntry);
      }
    }

    const daily = Array.from(dailyMap.values()).map((d) => ({ ...d, revenue: roundMoney(d.revenue) }));
    const weekly = Array.from(weeklyMap.values())
      .sort((a, b) => a.week.localeCompare(b.week))
      .map((w) => ({ ...w, revenue: roundMoney(w.revenue) }));
    const monthly = Array.from(monthlyMap.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({ ...m, revenue: roundMoney(m.revenue) }));
    const routePopularity = Array.from(routeMap.values())
      .map((r) => ({ ...r, revenue: roundMoney(r.revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);
    const busOccupancy = busRows.slice(0, 10).map((b) => ({
      busId: b.busId,
      name: b.name,
      registrationNumber: b.registrationNumber,
      totalSeats: b.totalSeats,
      seatsSold: b.seatsSold,
      occupancyRate: b.capacity > 0 ? roundMoney((b.seatsSold / b.capacity) * 100) : 0,
    }));
    const paymentStats = paymentGroups.map((g) => ({
      provider: g.provider,
      status: g.status as PaymentStatus,
      count: g._count._all,
      amount: roundMoney(toNumber(g._sum.amount)),
    }));

    const netRevenue = roundMoney(revenue - refunds);
    return {
      range: { from, to },
      totals: {
        bookings: bookings.length,
        confirmedBookings,
        cancelledBookings,
        passengers,
        revenue: roundMoney(revenue),
        refunds: roundMoney(refunds),
        netRevenue,
        averageBookingValue: confirmedBookings > 0 ? roundMoney(revenue / confirmedBookings) : 0,
      },
      daily,
      weekly,
      monthly,
      routePopularity,
      busOccupancy,
      paymentStats,
    };
  }

  private weekStart(date: string): string {
    const d = new Date(`${date}T00:00:00.000Z`);
    const day = d.getUTCDay();
    const diff = (day + 6) % 7;
    d.setUTCDate(d.getUTCDate() - diff);
    return d.toISOString().slice(0, 10);
  }

  private async busOccupancyInRange(rangeStart: Date, rangeEnd: Date): Promise<BusOccupancyRow[]> {
    return this.prisma.$queryRaw<BusOccupancyRow[]>`
      SELECT b.id AS "busId", b.name, b."registrationNumber", b."totalSeats",
        COALESCE(SUM(CASE WHEN bk.status = 'CONFIRMED' THEN bk."seatsCount" ELSE 0 END), 0)::int AS "seatsSold",
        COALESCE((SELECT COUNT(*) FROM "ScheduleSeat" ss JOIN "Schedule" s2 ON s2.id = ss."scheduleId"
                  WHERE s2."busId" = b.id AND s2.status <> 'CANCELLED'
                    AND s2."departAt" BETWEEN ${rangeStart} AND ${rangeEnd}), 0)::int AS capacity
      FROM "Bus" b
      LEFT JOIN "Schedule" s ON s."busId" = b.id AND s."departAt" BETWEEN ${rangeStart} AND ${rangeEnd}
      LEFT JOIN "Booking" bk ON bk."scheduleId" = s.id
      WHERE b.status <> 'ARCHIVED'
      GROUP BY b.id
      ORDER BY "seatsSold" DESC`;
  }

  async exportCsv(type: string, fromInput?: string, toInput?: string): Promise<{ csv: string; filename: string }> {
    const { from, to } = this.resolveRange(fromInput, toInput);
    const rangeStart = colomboDayRange(from).start;
    const rangeEnd = colomboDayRange(to).end;

    if (type === 'bookings') {
      const rows = await this.prisma.booking.findMany({
        where: { createdAt: { gte: rangeStart, lte: rangeEnd } },
        include: {
          user: { select: { fullName: true, email: true } },
          schedule: { include: { route: true, bus: true } },
          payment: { select: { status: true, provider: true, amount: true, providerRef: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      const csv = toCsv(
        rows.map((b) => ({
          reference: b.reference,
          status: b.status,
          bookedBy: b.user?.fullName ?? 'Guest',
          bookedByEmail: b.user?.email ?? b.contactEmail,
          contactEmail: b.contactEmail,
          contactPhone: b.contactPhone,
          route: `${b.schedule.route.origin} -> ${b.schedule.route.destination}`,
          bus: `${b.schedule.bus.name} (${b.schedule.bus.registrationNumber})`,
          departure: formatColomboDateTime(b.schedule.departAt),
          seats: b.seatsCount,
          totalLkr: toNumber(b.totalAmount),
          refundLkr: toNumber(b.refundAmount),
          paymentStatus: b.payment?.status ?? '',
          paymentProvider: b.payment?.provider ?? '',
          paymentRef: b.payment?.providerRef ?? '',
          createdAt: formatColomboDateTime(b.createdAt),
        })),
        [
          { key: 'reference', header: 'Reference' },
          { key: 'status', header: 'Status' },
          { key: 'bookedBy', header: 'Booked By' },
          { key: 'bookedByEmail', header: 'Booked By Email' },
          { key: 'contactEmail', header: 'Contact Email' },
          { key: 'contactPhone', header: 'Contact Phone' },
          { key: 'route', header: 'Route' },
          { key: 'bus', header: 'Bus' },
          { key: 'departure', header: 'Departure' },
          { key: 'seats', header: 'Seats' },
          { key: 'totalLkr', header: 'Total (LKR)' },
          { key: 'refundLkr', header: 'Refund (LKR)' },
          { key: 'paymentStatus', header: 'Payment Status' },
          { key: 'paymentProvider', header: 'Payment Provider' },
          { key: 'paymentRef', header: 'Payment Ref' },
          { key: 'createdAt', header: 'Created At' },
        ],
      );
      return { csv, filename: `bustix-bookings-${from}_${to}.csv` };
    }

    const summary = await this.summary(from, to);
    if (type === 'revenue') {
      const csv = toCsv(
        summary.daily.map((d) => ({
          date: d.date,
          bookings: d.bookings,
          confirmedBookings: d.confirmedBookings,
          cancelledBookings: d.cancelledBookings,
          passengers: d.passengers,
          revenueLkr: d.revenue,
        })),
        [
          { key: 'date', header: 'Date' },
          { key: 'bookings', header: 'Bookings' },
          { key: 'confirmedBookings', header: 'Confirmed Bookings' },
          { key: 'cancelledBookings', header: 'Cancelled Bookings' },
          { key: 'passengers', header: 'Passengers' },
          { key: 'revenueLkr', header: 'Revenue (LKR)' },
        ],
      );
      return { csv, filename: `bustix-revenue-${from}_${to}.csv` };
    }
    if (type === 'routes') {
      const csv = toCsv(
        summary.routePopularity.map((r) => ({
          route: r.routeName,
          origin: r.origin,
          destination: r.destination,
          bookings: r.bookings,
          passengers: r.passengers,
          revenueLkr: r.revenue,
        })),
        [
          { key: 'route', header: 'Route' },
          { key: 'origin', header: 'Origin' },
          { key: 'destination', header: 'Destination' },
          { key: 'bookings', header: 'Bookings' },
          { key: 'passengers', header: 'Passengers' },
          { key: 'revenueLkr', header: 'Revenue (LKR)' },
        ],
      );
      return { csv, filename: `bustix-routes-${from}_${to}.csv` };
    }
    if (type === 'buses') {
      const csv = toCsv(
        summary.busOccupancy.map((b) => ({
          bus: b.name,
          registrationNumber: b.registrationNumber,
          totalSeats: b.totalSeats,
          seatsSold: b.seatsSold,
          occupancyPercent: b.occupancyRate,
        })),
        [
          { key: 'bus', header: 'Bus' },
          { key: 'registrationNumber', header: 'Registration Number' },
          { key: 'totalSeats', header: 'Total Seats' },
          { key: 'seatsSold', header: 'Seats Sold' },
          { key: 'occupancyPercent', header: 'Occupancy %' },
        ],
      );
      return { csv, filename: `bustix-buses-${from}_${to}.csv` };
    }
    throw new AppError('INVALID_REPORT_TYPE', 'Unknown report type. Use bookings, revenue, routes or buses.', 400);
  }
}
