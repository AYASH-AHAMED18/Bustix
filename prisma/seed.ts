/* eslint-disable no-console */
import { PrismaClient, type BookingStatus, type BusType, type PaymentProvider, type Prisma, type SeatCategory, type SeatingTemplate } from '@prisma/client';
import argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { DEFAULT_AMENITIES, PERMISSIONS, PERMISSION_DEFINITIONS, ROLE_PERMISSIONS, ROLES, TICKET_QR_PREFIX } from '@bustix/shared-config';
import { generateSeatLayout, defaultTemplateForBusType } from '@bustix/seat-layout';

const prisma = new PrismaClient();

const SRI_LANKA_OFFSET_MINUTES = 330;

function toColomboDate(date: Date): string {
  const shifted = new Date(date.getTime() + SRI_LANKA_OFFSET_MINUTES * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function colomboToUtc(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - SRI_LANKA_OFFSET_MINUTES * 60_000);
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundNearest10(value: number): number {
  return Math.round(value / 10) * 10;
}

function randomCode(length: number, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// ---------------------------------------------------------------------------
// Static reference data
// ---------------------------------------------------------------------------

const ROLE_DESCRIPTIONS: Record<string, string> = {
  SUPER_ADMIN: 'Full system access including users, roles and settings',
  ADMIN: 'Administrative access to operations, pricing and reports',
  MANAGER: 'Operations manager: schedules, buses, routes and reporting',
  BOOKING_STAFF: 'Counter and support staff who manage customer bookings',
  CUSTOMER: 'Traveller who searches, books and pays for tickets',
};

interface SeedUser {
  key: string;
  email: string;
  fullName: string;
  phone: string;
  password: string;
  role: keyof typeof ROLE_PERMISSIONS;
}

const USERS: SeedUser[] = [
  { key: 'admin', email: 'admin@bustix.lk', fullName: 'Bustix Admin', phone: '+94 11 234 5678', password: 'Admin@12345', role: 'SUPER_ADMIN' },
  { key: 'manager', email: 'manager@bustix.lk', fullName: 'Dilani Perera', phone: '+94 77 100 2000', password: 'Manager@12345', role: 'MANAGER' },
  { key: 'staff', email: 'staff@bustix.lk', fullName: 'Kasun Silva', phone: '+94 71 100 3000', password: 'Staff@12345', role: 'BOOKING_STAFF' },
  { key: 'customer', email: 'customer@bustix.lk', fullName: 'Nimal Fernando', phone: '+94 77 123 4567', password: 'Customer@12345', role: 'CUSTOMER' },
  { key: 'sachini', email: 'sachini@example.com', fullName: 'Sachini Jayasinghe', phone: '+94 76 555 0192', password: 'Customer@12345', role: 'CUSTOMER' },
  { key: 'pasindu', email: 'pasindu@example.com', fullName: 'Pasindu Wijesinghe', phone: '+94 70 444 8821', password: 'Customer@12345', role: 'CUSTOMER' },
];

interface SeedBus {
  key: string;
  name: string;
  registrationNumber: string;
  busType: BusType;
  operatorName: string;
  totalSeats: number;
  seatingTemplate?: SeatingTemplate;
  description: string;
  amenities: string[];
}

const BUSES: SeedBus[] = [
  {
    key: 'B1',
    name: 'Bustix Royal',
    registrationNumber: 'WP-NB-4521',
    busType: 'LUXURY',
    operatorName: 'Bustix Travels',
    totalSeats: 28,
    seatingTemplate: 'LUXURY_2_1',
    description: 'Flagship 2+1 luxury coach with reclining leather seats, onboard entertainment and generous legroom.',
    amenities: ['WiFi', 'Air Conditioning', 'USB Charging', 'Reclining Seats', 'Refreshments', 'Entertainment', 'Blanket', 'Reading Light'],
  },
  {
    key: 'B2',
    name: 'Bustix Grand',
    registrationNumber: 'WP-CB-7830',
    busType: 'SEMI_LUXURY',
    operatorName: 'Bustix Travels',
    totalSeats: 40,
    seatingTemplate: 'STANDARD_2_2',
    description: 'Comfortable 2+2 semi-luxury coach ideal for daily intercity express services.',
    amenities: ['Air Conditioning', 'USB Charging', 'Reclining Seats', 'Refreshments', 'Reading Light'],
  },
  {
    key: 'B3',
    name: 'Bustix Luxe',
    registrationNumber: 'WP-KD-1198',
    busType: 'AC_LUXURY',
    operatorName: 'Bustix Premium Lines',
    totalSeats: 28,
    seatingTemplate: 'LUXURY_2_1',
    description: 'Premium air-conditioned luxury coach with 2+1 seating, snacks and GPS-tracked journeys.',
    amenities: ['WiFi', 'Air Conditioning', 'USB Charging', 'Reclining Seats', 'Refreshments', 'Entertainment', 'Blanket', 'CCTV', 'Reading Light'],
  },
  {
    key: 'B4',
    name: 'Bustix Metro',
    registrationNumber: 'WP-NA-5566',
    busType: 'NORMAL',
    operatorName: 'Bustix Travels',
    totalSeats: 40,
    seatingTemplate: 'STANDARD_2_2',
    description: 'Reliable everyday service with 2+2 seating and essential onboard amenities.',
    amenities: ['USB Charging', 'Reading Light', 'Refreshments'],
  },
  {
    key: 'B5',
    name: 'Bustix Prima',
    registrationNumber: 'WP-BA-9042',
    busType: 'AC_SEMI_LUXURY',
    operatorName: 'Bustix Premium Lines',
    totalSeats: 40,
    seatingTemplate: 'STANDARD_2_2',
    description: 'Air-conditioned semi-luxury coach built for long-haul overnight routes.',
    amenities: ['Air Conditioning', 'USB Charging', 'Reclining Seats', 'Refreshments', 'Reading Light', 'CCTV', 'Luggage Space'],
  },
  {
    key: 'B6',
    name: 'Bustix Coastal',
    registrationNumber: 'WP-CA-3377',
    busType: 'NORMAL',
    operatorName: 'Bustix Travels',
    totalSeats: 40,
    seatingTemplate: 'STANDARD_2_2',
    description: 'Value-focused coach serving heritage and coastal routes.',
    amenities: ['USB Charging', 'Refreshments', 'Reading Light', 'Luggage Space'],
  },
];

interface SeedRoute {
  key: string;
  name: string;
  origin: string;
  destination: string;
  distanceKm: number;
  estimatedMinutes: number;
  description: string;
  discountPercent: number;
  discountLabel: string | null;
  stops: { name: string; offsetMinutes: number }[];
}

const ROUTES: SeedRoute[] = [
  {
    key: 'CMB-KANDY',
    name: 'Colombo – Kandy Express',
    origin: 'Colombo',
    destination: 'Kandy',
    distanceKm: 115,
    estimatedMinutes: 210,
    description: 'Scenic express service from Colombo Fort through Kegalle and Peradeniya to the hill capital.',
    discountPercent: 5,
    discountLabel: 'Hill country early bird',
    stops: [
      { name: 'Colombo Fort', offsetMinutes: 0 },
      { name: 'Kadawatha', offsetMinutes: 25 },
      { name: 'Kegalle', offsetMinutes: 95 },
      { name: 'Peradeniya', offsetMinutes: 175 },
      { name: 'Kandy', offsetMinutes: 210 },
    ],
  },
  {
    key: 'CMB-GALLE',
    name: 'Colombo – Galle Coastal Line',
    origin: 'Colombo',
    destination: 'Galle',
    distanceKm: 125,
    estimatedMinutes: 105,
    description: 'Fast southern coastal express via the E01 highway with stops at Mount Lavinia, Kalutara and Hikkaduwa.',
    discountPercent: 0,
    discountLabel: null,
    stops: [
      { name: 'Colombo Fort', offsetMinutes: 0 },
      { name: 'Mount Lavinia', offsetMinutes: 20 },
      { name: 'Kalutara', offsetMinutes: 50 },
      { name: 'Hikkaduwa', offsetMinutes: 85 },
      { name: 'Galle', offsetMinutes: 105 },
    ],
  },
  {
    key: 'CMB-JAFFNA',
    name: 'Colombo – Jaffna Night Express',
    origin: 'Colombo',
    destination: 'Jaffna',
    distanceKm: 395,
    estimatedMinutes: 540,
    description: 'Overnight long-haul service to the northern peninsula via Kurunegala, Anuradhapura and Vavuniya.',
    discountPercent: 0,
    discountLabel: null,
    stops: [
      { name: 'Colombo Fort', offsetMinutes: 0 },
      { name: 'Kurunegala', offsetMinutes: 120 },
      { name: 'Anuradhapura', offsetMinutes: 270 },
      { name: 'Vavuniya', offsetMinutes: 390 },
      { name: 'Kilinochchi', offsetMinutes: 470 },
      { name: 'Jaffna', offsetMinutes: 540 },
    ],
  },
  {
    key: 'CMB-ANU',
    name: 'Colombo – Anuradhapura Heritage Route',
    origin: 'Colombo',
    destination: 'Anuradhapura',
    distanceKm: 205,
    estimatedMinutes: 240,
    description: 'Journey to the ancient capital via Kurunegala and Dambulla.',
    discountPercent: 0,
    discountLabel: null,
    stops: [
      { name: 'Colombo Fort', offsetMinutes: 0 },
      { name: 'Kurunegala', offsetMinutes: 100 },
      { name: 'Dambulla', offsetMinutes: 180 },
      { name: 'Anuradhapura', offsetMinutes: 240 },
    ],
  },
  {
    key: 'KANDY-NE',
    name: 'Kandy – Nuwara Eliya Hill Country',
    origin: 'Kandy',
    destination: 'Nuwara Eliya',
    distanceKm: 80,
    estimatedMinutes: 180,
    description: 'Winding highland route through Gampola and Hatton to Little England.',
    discountPercent: 5,
    discountLabel: 'Hill country early bird',
    stops: [
      { name: 'Kandy', offsetMinutes: 0 },
      { name: 'Gampola', offsetMinutes: 30 },
      { name: 'Hatton', offsetMinutes: 100 },
      { name: 'Nuwara Eliya', offsetMinutes: 180 },
    ],
  },
  {
    key: 'CMB-NEGOMBO',
    name: 'Colombo – Negombo Airport Shuttle',
    origin: 'Colombo',
    destination: 'Negombo',
    distanceKm: 40,
    estimatedMinutes: 45,
    description: 'Quick airport and coastal shuttle via Katunayake.',
    discountPercent: 0,
    discountLabel: null,
    stops: [
      { name: 'Colombo Fort', offsetMinutes: 0 },
      { name: 'Katunayake', offsetMinutes: 35 },
      { name: 'Negombo', offsetMinutes: 45 },
    ],
  },
];

const BUS_TYPE_MULTIPLIER: Record<BusType, number> = {
  NORMAL: 1,
  SEMI_LUXURY: 1.25,
  LUXURY: 1.6,
  AC_SEMI_LUXURY: 1.45,
  AC_LUXURY: 1.85,
};

const DAY_SERVICES: { route: string; bus: string; depart: string }[] = [
  { route: 'CMB-KANDY', bus: 'B1', depart: '07:00' },
  { route: 'CMB-KANDY', bus: 'B2', depart: '16:00' },
  { route: 'CMB-GALLE', bus: 'B3', depart: '06:45' },
  { route: 'CMB-GALLE', bus: 'B4', depart: '14:30' },
  { route: 'CMB-JAFFNA', bus: 'B5', depart: '20:30' },
  { route: 'CMB-ANU', bus: 'B6', depart: '07:15' },
  { route: 'KANDY-NE', bus: 'B1', depart: '12:30' },
  { route: 'CMB-NEGOMBO', bus: 'B3', depart: '12:00' },
];

const BOOKING_FEE = 150;
const HOLD_MINUTES = 10;

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
    throw new Error('Refusing to seed in production (set ALLOW_PROD_SEED=true to override)');
  }
  console.log('Seeding Bustix database...');

  await prisma.$executeRawUnsafe(`TRUNCATE TABLE
    "RolePermission", "RefreshToken", "PasswordResetToken", "Notification", "AuditLog", "ContactMessage",
    "Ticket", "PaymentTransaction", "Payment", "BookingPassenger", "Booking", "SeatHold",
    "ScheduleFareOverride", "ScheduleSeat", "Schedule", "Fare", "PromoCode", "Seat", "SeatLayout",
    "BusAmenity", "Bus", "RouteStop", "Route", "User", "Permission", "Role", "SystemSetting"
    RESTART IDENTITY CASCADE`);

  // --- Roles & permissions -------------------------------------------------
  const permissionRecords = PERMISSION_DEFINITIONS.map((p) => ({ code: p.code, description: p.description }));
  await prisma.permission.createMany({ data: permissionRecords });
  const permissions = await prisma.permission.findMany();
  const permissionByCode = new Map(permissions.map((p) => [p.code, p.id]));

  for (const roleName of Object.values(ROLES)) {
    const role = await prisma.role.create({ data: { name: roleName, description: ROLE_DESCRIPTIONS[roleName] } });
    const codes = ROLE_PERMISSIONS[roleName] ?? [];
    if (codes.length > 0) {
      await prisma.rolePermission.createMany({
        data: codes.map((code) => ({ roleId: role.id, permissionId: permissionByCode.get(code) as string })).filter((r) => Boolean(r.permissionId)),
        skipDuplicates: true,
      });
    }
  }
  const roles = await prisma.role.findMany();
  const roleByName = new Map(roles.map((r) => [r.name, r.id]));

  // --- Users ---------------------------------------------------------------
  const userByKey = new Map<string, { id: string; email: string; fullName: string; phone: string }>();
  for (const u of USERS) {
    const passwordHash = await argon2.hash(u.password, { type: argon2.argon2id });
    const created = await prisma.user.create({
      data: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        phone: u.phone,
        roleId: roleByName.get(u.role) as string,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        lastLoginAt: u.role === 'CUSTOMER' ? null : new Date(Date.now() - 3_600_000),
      },
    });
    userByKey.set(u.key, { id: created.id, email: created.email, fullName: created.fullName, phone: created.phone ?? '' });
  }
  const admin = userByKey.get('admin')!;

  // --- Amenities -----------------------------------------------------------
  await prisma.busAmenity.createMany({ data: DEFAULT_AMENITIES.map((a) => ({ name: a.name, icon: a.icon })), skipDuplicates: true });
  const amenities = await prisma.busAmenity.findMany();
  const amenityByName = new Map(amenities.map((a) => [a.name, a.id]));

  // --- Settings ------------------------------------------------------------
  await prisma.systemSetting.create({
    data: {
      key: 'app_settings',
      value: {
        holdMinutes: HOLD_MINUTES,
        maxSeatsPerBooking: 6,
        bookingFee: BOOKING_FEE,
        companyName: 'Bustix',
        supportEmail: 'support@bustix.lk',
        supportPhone: '+94 11 234 5678',
        journeyReminderHours: 24,
      },
    },
  });

  // --- Buses with generated seat layouts -----------------------------------
  const busByKey = new Map<string, { id: string; busType: BusType; name: string; registrationNumber: string; totalSeats: number; seats: { id: string; seatNumber: string; seatCategory: SeatCategory }[] }>();
  for (const b of BUSES) {
    const template = b.seatingTemplate ?? defaultTemplateForBusType(b.busType);
    const layout = generateSeatLayout({ totalSeats: b.totalSeats, template });
    const bus = await prisma.bus.create({
      data: {
        name: b.name,
        registrationNumber: b.registrationNumber,
        busType: b.busType,
        operatorName: b.operatorName,
        totalSeats: b.totalSeats,
        seatingTemplate: template,
        status: 'ACTIVE',
        description: b.description,
        images: [],
        amenities: { connect: b.amenities.map((name) => ({ name })) },
        seatLayout: {
          create: {
            template: layout.template,
            totalSeats: layout.totalSeats,
            rows: layout.rows,
            leftSeats: layout.leftSeats,
            aisleSeats: layout.aisleSeats,
            rightSeats: layout.rightSeats,
            lengthM: layout.lengthM,
            widthM: layout.widthM,
            heightM: layout.heightM,
            aisleWidthM: layout.aisleWidthM,
            rowPitchM: layout.rowPitchM,
            frontZoneM: layout.frontZoneM,
            rearZoneM: layout.rearZoneM,
            seatWidthM: layout.seatWidthM,
            seatDepthM: layout.seatDepthM,
            config: { seatsPerRow: layout.seatsPerRow, template: layout.template },
            version: 1,
          },
        },
      },
      include: { seatLayout: true },
    });
    if (!bus.seatLayout) throw new Error(`Bus ${b.key} layout was not created`);
    await prisma.seat.createMany({
      data: layout.seats.map((s) => ({
        busId: bus.id,
        layoutId: bus.seatLayout!.id,
        seatNumber: s.seatNumber,
        seatLetter: s.seatLetter,
        row: s.row,
        column: s.column,
        positionIndex: s.positionIndex,
        side: s.side,
        category: s.category,
        x: s.x,
        z: s.z,
        isActive: true,
      })),
    });
    const seats = await prisma.seat.findMany({
      where: { busId: bus.id },
      orderBy: { positionIndex: 'asc' },
      select: { id: true, seatNumber: true, category: true },
    });
    busByKey.set(b.key, { id: bus.id, busType: b.busType, name: bus.name, registrationNumber: bus.registrationNumber, totalSeats: bus.totalSeats, seats: seats.map((s) => ({ id: s.id, seatNumber: s.seatNumber, seatCategory: s.category })) });
    for (const amenity of b.amenities) {
      if (!amenityByName.has(amenity)) {
        await prisma.busAmenity.create({ data: { name: amenity } });
      }
    }
  }
  void amenities;

  // --- Routes & stops ------------------------------------------------------
  const routeByKey = new Map<string, { id: string; name: string; origin: string; destination: string; distanceKm: number; estimatedMinutes: number; discountPercent: number; discountLabel: string | null }>();
  for (const r of ROUTES) {
    const route = await prisma.route.create({
      data: {
        name: r.name,
        origin: r.origin,
        destination: r.destination,
        distanceKm: r.distanceKm,
        estimatedMinutes: r.estimatedMinutes,
        description: r.description,
        status: 'ACTIVE',
        stops: { create: r.stops.map((s, i) => ({ name: s.name, sequence: i + 1, offsetMinutes: s.offsetMinutes })) },
      },
    });
    routeByKey.set(r.key, {
      id: route.id,
      name: route.name,
      origin: route.origin,
      destination: route.destination,
      distanceKm: r.distanceKm,
      estimatedMinutes: r.estimatedMinutes,
      discountPercent: r.discountPercent,
      discountLabel: r.discountLabel,
    });
  }

  // --- Fare matrix: every route x bus type x seat category ----------------
  const BUS_TYPES: BusType[] = ['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY'];
  const fareKey = (routeId: string, busType: BusType, seatCategory: SeatCategory) => `${routeId}:${busType}:${seatCategory}`;
  const fares = new Map<string, { basePrice: number; discountPercent: number; holidaySurchargePercent: number }>();
  for (const r of ROUTES) {
    const route = routeByKey.get(r.key)!;
    for (const busType of BUS_TYPES) {
      for (const category of ['STANDARD', 'PREMIUM'] as SeatCategory[]) {
        const base = roundNearest10(r.distanceKm * 8 * BUS_TYPE_MULTIPLIER[busType] * (category === 'PREMIUM' ? 1.25 : 1));
        await prisma.fare.create({
          data: {
            routeId: route.id,
            busType,
            seatCategory: category,
            basePrice: base,
            discountPercent: route.discountPercent,
            discountLabel: route.discountPercent > 0 ? route.discountLabel : null,
            holidaySurchargePercent: 0,
            active: true,
          },
        });
        fares.set(fareKey(route.id, busType, category), {
          basePrice: base,
          discountPercent: route.discountPercent,
          holidaySurchargePercent: 0,
        });
      }
    }
  }

  // --- Promo codes ---------------------------------------------------------
  const now = new Date();
  await prisma.promoCode.createMany({
    data: [
      {
        code: 'WELCOME10',
        description: '10% off your first booking (max LKR 500)',
        discountPercent: 10,
        maxDiscountAmount: 500,
        minSpend: 2000,
        active: true,
        validFrom: addMinutes(now, -24 * 60),
        validTo: addMinutes(now, 90 * 24 * 60),
        usageLimit: 1000,
      },
      {
        code: 'FAMILY15',
        description: '15% off family bookings above LKR 6,000 (max LKR 1,200)',
        discountPercent: 15,
        maxDiscountAmount: 1200,
        minSpend: 6000,
        active: true,
        validFrom: addMinutes(now, -24 * 60),
        validTo: addMinutes(now, 90 * 24 * 60),
        usageLimit: 300,
      },
      {
        code: 'STUDENT5',
        description: '5% student discount (max LKR 300)',
        discountPercent: 5,
        maxDiscountAmount: 300,
        minSpend: 1000,
        active: true,
        validFrom: addMinutes(now, -24 * 60),
        validTo: addMinutes(now, 90 * 24 * 60),
        usageLimit: 500,
      },
    ],
  });

  // --- Schedules for the next 14 days --------------------------------------
  const today = toColomboDate(now);
  type SeedSchedule = Prisma.ScheduleGetPayload<{
    include: { scheduleSeats: { include: { seat: true } }; route: true; bus: true };
  }>;
  const createdSchedules: SeedSchedule[] = [];

  for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
    const dateStr = addDays(today, dayOffset);
    for (const svc of DAY_SERVICES) {
      const route = routeByKey.get(svc.route)!;
      const bus = busByKey.get(svc.bus)!;
      const departAt = colomboToUtc(dateStr, svc.depart);
      if (departAt.getTime() <= now.getTime() + 30 * 60_000) continue;
      const arriveAt = addMinutes(departAt, route.estimatedMinutes);
      const schedule = await prisma.schedule.create({
        data: {
          busId: bus.id,
          routeId: route.id,
          departAt,
          arriveAt,
          status: 'SCHEDULED',
          notes: `${svc.depart} departure from ${route.origin}`,
          recurringGroupId: `seed-${svc.route}-${svc.bus}-${svc.depart.replace(':', '')}`,
          scheduleSeats: { create: bus.seats.map((s) => ({ seatId: s.id })) },
        },
        include: { scheduleSeats: { include: { seat: true } }, route: true, bus: true },
      });
      createdSchedules.push(schedule);
    }
  }
  createdSchedules.sort((a, b) => a.departAt.getTime() - b.departAt.getTime());
  console.log(`Created ${createdSchedules.length} schedules across 14 days`);

  // --- Sample bookings, payments & tickets ---------------------------------
  const usedSeats = new Map<string, Set<string>>();
  const futureSchedules = createdSchedules.filter((s) => s.departAt.getTime() > now.getTime() + 2 * 3_600_000);
  const pickSchedule = (index: number): SeedSchedule => futureSchedules[index % futureSchedules.length];

  const pickSeats = (schedule: SeedSchedule, count: number): { scheduleSeatId: string; seatId: string; seatNumber: string; category: SeatCategory }[] => {
    const used = usedSeats.get(schedule.id) ?? new Set<string>();
    const chosen: { scheduleSeatId: string; seatId: string; seatNumber: string; category: SeatCategory }[] = [];
    for (const ss of schedule.scheduleSeats) {
      if (chosen.length >= count) break;
      if (used.has(ss.seat.seatNumber)) continue;
      if (!ss.seat.isActive) continue;
      used.add(ss.seat.seatNumber);
      chosen.push({ scheduleSeatId: ss.id, seatId: ss.seatId, seatNumber: ss.seat.seatNumber, category: ss.seat.category });
    }
    if (chosen.length < count) throw new Error(`Not enough free seats on schedule ${schedule.id}`);
    usedSeats.set(schedule.id, used);
    return chosen;
  };

  const priceSeat = (schedule: SeedSchedule, category: SeatCategory) => {
    const fare = fares.get(fareKey(schedule.routeId, schedule.bus.busType, category));
    if (!fare) throw new Error(`Missing fare for ${schedule.routeId}/${schedule.bus.busType}/${category}`);
    const basePrice = round2(fare.basePrice);
    const discountAmount = round2((basePrice * fare.discountPercent) / 100);
    const afterDiscount = round2(basePrice - discountAmount);
    const surchargeAmount = round2((afterDiscount * fare.holidaySurchargePercent) / 100);
    return { basePrice, discountPercent: fare.discountPercent, discountAmount, holidaySurchargePercent: fare.holidaySurchargePercent, surchargeAmount, price: round2(afterDiscount + surchargeAmount) };
  };

  let referenceCounter = 0;
  const nextReference = () => `BTX-S${String(++referenceCounter).padStart(5, '0')}`;
  let ticketCounter = 0;

  const PROMOS: Record<string, { discountPercent: number; maxDiscountAmount: number; minSpend: number }> = {
    WELCOME10: { discountPercent: 10, maxDiscountAmount: 500, minSpend: 2000 },
    FAMILY15: { discountPercent: 15, maxDiscountAmount: 1200, minSpend: 6000 },
    STUDENT5: { discountPercent: 5, maxDiscountAmount: 300, minSpend: 1000 },
  };

  interface SeedBookingInput {
    schedule: SeedSchedule;
    userKey: string;
    seatCount: number;
    mode: 'CONFIRMED' | 'PENDING' | 'CANCELLED' | 'EXPIRED';
    createdAt: Date;
    promoCode?: string;
    passengers: string[];
  }

  const createSeedBooking = async (input: SeedBookingInput) => {
    const user = userByKey.get(input.userKey)!;
    const schedule = input.schedule;
    const seats = pickSeats(schedule, input.seatCount);
    const items = seats.map((seat) => {
      const pricing = priceSeat(schedule, seat.category);
      return {
        scheduleSeatId: seat.scheduleSeatId,
        seatId: seat.seatId,
        seatNumber: seat.seatNumber,
        category: seat.category,
        ...pricing,
      };
    });
    const subtotal = round2(items.reduce((sum, i) => sum + i.price, 0));
    const discountAmount = round2(items.reduce((sum, i) => sum + i.discountAmount, 0));
    const surchargeAmount = round2(items.reduce((sum, i) => sum + i.surchargeAmount, 0));
    let promoDiscount = 0;
    let promoCode: string | null = null;
    if (input.promoCode) {
      const promo = PROMOS[input.promoCode];
      if (promo && subtotal >= promo.minSpend) {
        promoDiscount = round2(Math.min(promo.maxDiscountAmount, (subtotal * promo.discountPercent) / 100));
        promoCode = input.promoCode;
      }
    }
    const totalAmount = round2(Math.max(0, subtotal - promoDiscount + BOOKING_FEE));
    const reference = nextReference();
    const createdAt = input.createdAt;
    const confirmedAt = input.mode === 'CONFIRMED' ? addMinutes(createdAt, 4) : null;
    const cancelledAt = input.mode === 'CANCELLED' || input.mode === 'EXPIRED' ? addMinutes(createdAt, 65) : null;
    const holdExpiresAt = input.mode === 'PENDING' ? addMinutes(now, HOLD_MINUTES - 2) : null;

    const snapshot = {
      quote: {
        items,
        subtotal,
        discountAmount,
        surchargeAmount,
        promoDiscount,
        promoCode,
        bookingFee: BOOKING_FEE,
        total: totalAmount,
        currency: 'LKR',
      },
      schedule: {
        id: schedule.id,
        departAt: schedule.departAt.toISOString(),
        arriveAt: schedule.arriveAt.toISOString(),
        busName: schedule.bus.name,
        registrationNumber: schedule.bus.registrationNumber,
        busType: schedule.bus.busType,
        origin: schedule.route.origin,
        destination: schedule.route.destination,
      },
      contact: { email: user.email, phone: user.phone },
    };

    const paymentStatus = input.mode === 'CONFIRMED' ? 'SUCCESS' : input.mode === 'PENDING' ? 'PENDING' : input.mode === 'CANCELLED' ? 'REFUNDED' : 'CANCELLED';
    const providerRef = `SBX-SEED-${reference}`;
    const ticketNumber = `TKT-${toColomboDate(createdAt).replace(/-/g, '')}-${randomCode(6)}`;
    const verificationCode = randomBytes(18).toString('hex');
    const bookingStatus: BookingStatus = input.mode;

    const booking = await prisma.$transaction(async (tx) => {
      const created = await tx.booking.create({
        data: {
          reference,
          userId: user.id,
          scheduleId: schedule.id,
          status: bookingStatus,
          seatsCount: seats.length,
          subtotal,
          discountAmount,
          surchargeAmount,
          promoDiscount,
          promoCode,
          bookingFee: BOOKING_FEE,
          totalAmount,
          refundAmount: input.mode === 'CANCELLED' ? totalAmount : 0,
          currency: 'LKR',
          contactEmail: user.email,
          contactPhone: user.phone,
          priceSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          createdAt,
          confirmedAt,
          cancelledAt,
          cancellationReason: input.mode === 'CANCELLED' ? 'Changed travel plans' : input.mode === 'EXPIRED' ? 'Payment window expired' : null,
          expiresAt: input.mode === 'PENDING' ? holdExpiresAt : null,
          passengers: {
            create: seats.map((seat, index) => {
              const item = items[index];
              return {
                fullName: input.passengers[index] ?? input.passengers[0],
                email: user.email,
                phone: user.phone,
                nicPassport: `199${String(10000000 + referenceCounter * 137 + index).slice(0, 7)}V`,
                seatNumber: seat.seatNumber,
                scheduleSeatId: seat.scheduleSeatId,
                activeSeatKey: input.mode === 'CONFIRMED' || input.mode === 'PENDING' ? seat.scheduleSeatId : null,
                price: item.price,
                seatCategory: seat.category,
              };
            }),
          },
          payment: {
            create: {
              userId: user.id,
              provider: 'SANDBOX' as PaymentProvider,
              amount: totalAmount,
              currency: 'LKR',
              status: paymentStatus,
              providerRef,
              checkoutToken: `seed-checkout-${reference}`,
              failureReason: null,
              checkoutUrl: null,
              paidAt: input.mode === 'CONFIRMED' || input.mode === 'CANCELLED' ? confirmedAt : null,
              refundedAmount: input.mode === 'CANCELLED' ? totalAmount : 0,
              createdAt,
            },
          },
        },
        include: { payment: true },
      });
      const paymentId = created.payment!.id;
      const txnBase = { paymentId, amount: totalAmount, providerTxnId: null, reference: providerRef };
      const txns: Prisma.PaymentTransactionCreateManyInput[] = [];
      if (input.mode === 'CONFIRMED' || input.mode === 'CANCELLED') {
        txns.push({ ...txnBase, type: 'INITIATE', status: 'SUCCESS', providerTxnId: null, reference: providerRef });
        txns.push({ ...txnBase, type: 'PAYMENT', status: 'SUCCESS', providerTxnId: `SANDBOX-TXN-${reference}`, reference: providerRef, createdAt: confirmedAt ?? createdAt });
      } else if (input.mode === 'PENDING') {
        txns.push({ ...txnBase, type: 'INITIATE', status: 'SUCCESS', reference: providerRef });
      } else {
        txns.push({ ...txnBase, type: 'INITIATE', status: 'SUCCESS', reference: providerRef });
        txns.push({ ...txnBase, type: 'CANCEL', status: 'SUCCESS', reference: `EXP-${reference}`, createdAt: cancelledAt ?? createdAt } as Prisma.PaymentTransactionCreateManyInput);
      }
      if (input.mode === 'CANCELLED') {
        txns.push({ ...txnBase, type: 'REFUND', status: 'SUCCESS', reference: `REF-${reference}`, createdAt: cancelledAt ?? createdAt });
      }
      if (txns.length > 0) await tx.paymentTransaction.createMany({ data: txns });

      for (const seat of seats) {
        if (input.mode === 'CONFIRMED') {
          await tx.scheduleSeat.update({ where: { id: seat.scheduleSeatId }, data: { status: 'BOOKED', holdExpiresAt: null } });
          await tx.seatHold.create({
            data: { scheduleSeatId: seat.scheduleSeatId, userId: user.id, status: 'CONSUMED', expiresAt: holdExpiresAt ?? now, consumedAt: confirmedAt ?? now },
          });
        } else if (input.mode === 'PENDING') {
          await tx.scheduleSeat.update({ where: { id: seat.scheduleSeatId }, data: { status: 'HELD', holdExpiresAt } });
          await tx.seatHold.create({
            data: { scheduleSeatId: seat.scheduleSeatId, userId: user.id, status: 'ACTIVE', expiresAt: holdExpiresAt ?? now },
          });
        } else {
          await tx.seatHold.create({
            data: {
              scheduleSeatId: seat.scheduleSeatId,
              userId: user.id,
              status: input.mode === 'CANCELLED' ? 'RELEASED' : 'EXPIRED',
              expiresAt: holdExpiresAt ?? addMinutes(createdAt, HOLD_MINUTES),
              releasedAt: cancelledAt,
            },
          });
        }
      }

      if (promoCode && input.mode !== 'CANCELLED' && input.mode !== 'EXPIRED') {
        await tx.promoCode.update({ where: { code: promoCode }, data: { usedCount: { increment: 1 } } });
      }

      if (input.mode === 'CONFIRMED') {
        const ticket = await tx.ticket.create({
          data: { bookingId: created.id, ticketNumber, verificationCode, issuedAt: confirmedAt ?? now },
        });
        void ticket;
        await tx.notification.create({
          data: {
            userId: user.id,
            type: 'BOOKING_CONFIRMED',
            title: 'Booking confirmed',
            message: `Your payment of LKR ${totalAmount.toLocaleString()} was successful. Booking ${reference} for ${schedule.route.origin} → ${schedule.route.destination} on ${confirmedAt?.toISOString()} is confirmed. Ticket ${ticketNumber} is ready.`,
            data: { bookingId: created.id, reference, ticketNumber, scheduleId: schedule.id, amount: totalAmount },
            createdAt: confirmedAt ?? now,
          },
        });
      }
      return created;
    });
    ticketCounter += input.mode === 'CONFIRMED' ? 1 : 0;
    return booking;
  };

  const ts = (msAgo: number) => new Date(now.getTime() - msAgo);
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  // 10 confirmed bookings spread across the last 12 days and upcoming schedules
  const pax2 = ['Nimal Fernando', 'Kamala Fernando'];
  const pax1 = ['Sachini Jayasinghe'];
  const pax3 = ['Pasindu Wijesinghe', 'Ishara Wijesinghe', 'Tharindu Perera'];
  const pax2b = ['Sachini Jayasinghe', 'Ruwan Jayasinghe'];
  const pax2c = ['Nimal Fernando', 'Anoma Fernando'];
  const pax2d = ['Pasindu Wijesinghe', 'Dilhara Wijesinghe'];

  await createSeedBooking({ schedule: pickSchedule(0), userKey: 'customer', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(12 * DAY), promoCode: 'WELCOME10', passengers: pax2 });
  await createSeedBooking({ schedule: pickSchedule(8), userKey: 'sachini', seatCount: 1, mode: 'CONFIRMED', createdAt: ts(10 * DAY), passengers: pax1 });
  await createSeedBooking({ schedule: pickSchedule(16), userKey: 'pasindu', seatCount: 3, mode: 'CONFIRMED', createdAt: ts(8 * DAY), passengers: pax3 });
  await createSeedBooking({ schedule: pickSchedule(24), userKey: 'customer', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(6 * DAY), passengers: pax2c });
  await createSeedBooking({ schedule: pickSchedule(32), userKey: 'sachini', seatCount: 1, mode: 'CONFIRMED', createdAt: ts(4 * DAY), passengers: pax1 });
  await createSeedBooking({ schedule: pickSchedule(40), userKey: 'pasindu', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(3 * DAY), passengers: pax2d });
  await createSeedBooking({ schedule: pickSchedule(48), userKey: 'customer', seatCount: 1, mode: 'CONFIRMED', createdAt: ts(2 * DAY), passengers: ['Nimal Fernando'] });
  await createSeedBooking({ schedule: pickSchedule(56), userKey: 'sachini', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(1 * DAY), passengers: pax2b });
  await createSeedBooking({ schedule: pickSchedule(0), userKey: 'customer', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(5 * HOUR), passengers: ['Anoma Fernando', 'Kamala Fernando'] });
  await createSeedBooking({ schedule: pickSchedule(8), userKey: 'pasindu', seatCount: 2, mode: 'CONFIRMED', createdAt: ts(1 * HOUR), passengers: pax2d });

  // 2 pending payment bookings (seats currently held)
  await createSeedBooking({ schedule: pickSchedule(16), userKey: 'customer', seatCount: 2, mode: 'PENDING', createdAt: ts(2 * 60_000), passengers: ['Nimal Fernando', 'Kamala Fernando'] });
  await createSeedBooking({ schedule: pickSchedule(24), userKey: 'sachini', seatCount: 1, mode: 'PENDING', createdAt: ts(6 * 60_000), passengers: pax1 });

  // 2 cancelled bookings with refunds
  await createSeedBooking({ schedule: pickSchedule(24), userKey: 'customer', seatCount: 1, mode: 'CANCELLED', createdAt: ts(3 * DAY), passengers: ['Nimal Fernando'] });
  await createSeedBooking({ schedule: pickSchedule(32), userKey: 'sachini', seatCount: 2, mode: 'CANCELLED', createdAt: ts(7 * DAY), passengers: pax2b });

  // 1 expired booking
  await createSeedBooking({ schedule: pickSchedule(40), userKey: 'pasindu', seatCount: 1, mode: 'EXPIRED', createdAt: ts(2 * DAY), passengers: ['Pasindu Wijesinghe'] });

  // --- Welcome notifications, audit logs, contact messages -----------------
  for (const u of USERS) {
    const user = userByKey.get(u.key)!;
    await prisma.notification.create({
      data: {
        userId: user.id,
        type: 'WELCOME',
        title: 'Welcome to Bustix',
        message: `Hi ${user.fullName.split(' ')[0]}, welcome to Bustix! Search routes, pick your seat on the 3D bus map and travel across Sri Lanka.`,
        data: { cta: '/buses' },
        createdAt: ts(14 * DAY),
        readAt: u.role === 'CUSTOMER' ? null : ts(13 * DAY),
      },
    });
  }

  await prisma.auditLog.createMany({
    data: [
      { userId: admin.id, action: 'bus.create', entity: 'Bus', entityId: busByKey.get('B1')!.id, metadata: { name: 'Bustix Royal', registrationNumber: 'WP-NB-4521' }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(15 * DAY) },
      { userId: admin.id, action: 'route.create', entity: 'Route', entityId: routeByKey.get('CMB-KANDY')!.id, metadata: { name: 'Colombo – Kandy Express' }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(15 * DAY) },
      { userId: admin.id, action: 'schedule.create', entity: 'Schedule', entityId: createdSchedules[0]?.id ?? null, metadata: { count: createdSchedules.length, recurringDays: 14 }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(14 * DAY) },
      { userId: admin.id, action: 'pricing.fare.update', entity: 'Fare', entityId: null, metadata: { routes: ROUTES.length, busTypes: BUS_TYPES.length }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(14 * DAY) },
      { userId: admin.id, action: 'settings.update', entity: 'SystemSetting', entityId: 'app_settings', metadata: { holdMinutes: HOLD_MINUTES, bookingFee: BOOKING_FEE }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(14 * DAY) },
      { userId: admin.id, action: 'auth.login', entity: 'User', entityId: admin.id, metadata: { role: 'SUPER_ADMIN' }, ip: '127.0.0.1', userAgent: 'Seed', createdAt: ts(2 * HOUR) },
    ],
  });

  await prisma.contactMessage.createMany({
    data: [
      { name: 'Dinesh Kumara', email: 'dinesh@example.com', subject: 'Luggage allowance on Colombo–Jaffna night service', message: 'Could you confirm the luggage allowance for the overnight Jaffna express? We are a family of four travelling with two large suitcases.', handled: false, createdAt: ts(1 * DAY) },
      { name: 'Amaya Silva', email: 'amaya@example.com', subject: 'Refund timeline for cancelled booking', message: 'I cancelled a booking three days ago. How long does the refund take to appear on my card?', handled: true, createdAt: ts(4 * DAY) },
    ],
  });

  const counts = await Promise.all([
    prisma.bus.count(),
    prisma.route.count(),
    prisma.schedule.count(),
    prisma.scheduleSeat.count(),
    prisma.booking.count(),
    prisma.payment.count(),
    prisma.ticket.count(),
    prisma.user.count(),
  ]);
  console.log('Seed complete:', {
    buses: counts[0],
    routes: counts[1],
    schedules: counts[2],
    scheduleSeats: counts[3],
    bookings: counts[4],
    payments: counts[5],
    tickets: counts[6],
    users: counts[7],
    confirmedTicketsSeeded: ticketCounter,
    qrPrefix: TICKET_QR_PREFIX,
  });
  console.log('Demo credentials:');
  console.log('  Super admin : admin@bustix.lk / Admin@12345');
  console.log('  Manager     : manager@bustix.lk / Manager@12345');
  console.log('  Booking staff: staff@bustix.lk / Staff@12345');
  console.log('  Customer    : customer@bustix.lk / Customer@12345');
  console.log('  Customer 2  : sachini@example.com / Customer@12345');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
