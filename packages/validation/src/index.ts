import { z } from 'zod';
import { DEFAULT_MAX_SEATS_PER_BOOKING } from '@bustix/shared-config';

export const busTypeSchema = z.enum(['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY']);
export const seatingTemplateSchema = z.enum(['STANDARD_2_2', 'LUXURY_2_1']);
export const seatCategorySchema = z.enum(['STANDARD', 'PREMIUM']);
export const roleSchema = z.enum(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF', 'CUSTOMER']);

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address').max(160);
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[+0-9][0-9\s\-()]{6,19}$/, 'Enter a valid phone number');
export const nameSchema = z.string().trim().min(2, 'Must be at least 2 characters').max(80);

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const genderSchema = z.enum(['MALE', 'FEMALE'], {
  errorMap: () => ({ message: 'Select a gender' }),
});

const optionalEmailSchema = z
  .union([z.literal(''), emailSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));
const optionalPhoneSchema = z
  .union([z.literal(''), phoneSchema])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

export const registerSchema = z
  .object({
    fullName: nameSchema,
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    password: passwordSchema,
    gender: genderSchema,
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide an email or phone number',
    path: ['email'],
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .refine((v) => Boolean(v.email || v.phone), { message: 'Provide an email or phone number' });
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  fullName: nameSchema,
  phone: phoneSchema.optional().or(z.literal('')),
  gender: genderSchema.optional().or(z.literal('')),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');
const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm format (24h)');

export const busCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9\s-]{3,19}$/, 'Enter a valid registration number (e.g. WP-NA-1234)'),
  busType: busTypeSchema,
  operatorName: z.string().trim().min(2).max(80),
  totalSeats: z.coerce.number().int().min(1).max(80),
  seatingTemplate: seatingTemplateSchema.optional(),
  amenities: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  description: z.string().trim().max(1200).optional().or(z.literal('')),
  images: z.array(z.string().trim().url()).max(8).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});
export type BusCreateInput = z.infer<typeof busCreateSchema>;

export const busUpdateSchema = busCreateSchema.partial();
export type BusUpdateInput = z.infer<typeof busUpdateSchema>;

export const seatLayoutPreviewSchema = z.object({
  totalSeats: z.coerce.number().int().min(1).max(80),
  busType: busTypeSchema,
  seatingTemplate: seatingTemplateSchema.optional(),
  busId: z.string().optional(),
});
export type SeatLayoutPreviewInput = z.infer<typeof seatLayoutPreviewSchema>;

export const routeStopInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
});
export type RouteStopInput = z.infer<typeof routeStopInputSchema>;

export const routeCreateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional().or(z.literal('')),
  origin: z.string().trim().min(2).max(80),
  destination: z.string().trim().min(2).max(80),
  distanceKm: z.coerce.number().min(0).max(2000).optional(),
  estimatedMinutes: z.coerce.number().int().min(15).max(4320),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  stops: z.array(routeStopInputSchema).max(15).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});
export type RouteCreateInput = z.infer<typeof routeCreateSchema>;

export const routeUpdateSchema = routeCreateSchema.partial();
export type RouteUpdateInput = z.infer<typeof routeUpdateSchema>;

export const scheduleCreateSchema = z
  .object({
    busId: z.string().min(1, 'Select a bus'),
    routeId: z.string().min(1, 'Select a route'),
    departureDate: dateString,
    departureTime: timeString,
    arriveDate: dateString.optional().or(z.literal('')),
    arriveTime: timeString.optional().or(z.literal('')),
    notes: z.string().trim().max(500).optional().or(z.literal('')),
    recurrence: z
      .object({
        frequency: z.enum(['DAILY', 'WEEKLY']),
        count: z.coerce.number().int().min(1).max(30),
      })
      .optional(),
  })
  .refine(
    (v) => {
      if (!v.arriveDate && !v.arriveTime) return true;
      return Boolean(v.arriveDate && v.arriveTime);
    },
    { message: 'Provide both arrival date and arrival time, or neither', path: ['arriveTime'] },
  );
export type ScheduleCreateInput = z.infer<typeof scheduleCreateSchema>;

export const scheduleUpdateSchema = z.object({
  busId: z.string().min(1).optional(),
  routeId: z.string().min(1).optional(),
  departureDate: dateString.optional(),
  departureTime: timeString.optional(),
  arriveDate: dateString.optional().or(z.literal('')),
  arriveTime: timeString.optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ScheduleUpdateInput = z.infer<typeof scheduleUpdateSchema>;

export const fareUpsertSchema = z.object({
  routeId: z.string().min(1),
  busType: busTypeSchema,
  seatCategory: seatCategorySchema,
  basePrice: z.coerce.number().min(0).max(1000000),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  discountLabel: z.string().trim().max(60).optional().or(z.literal('')),
  holidaySurchargePercent: z.coerce.number().min(0).max(100).optional(),
  holidayLabel: z.string().trim().max(60).optional().or(z.literal('')),
  active: z.boolean().optional(),
});
export type FareUpsertInput = z.infer<typeof fareUpsertSchema>;

export const scheduleFareOverrideSchema = z.object({
  scheduleId: z.string().min(1),
  seatCategory: seatCategorySchema,
  price: z.union([z.coerce.number().min(0).max(1000000), z.null()]).optional(),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  discountLabel: z.string().trim().max(60).optional().or(z.literal('')),
  holidaySurchargePercent: z.coerce.number().min(0).max(100).optional(),
  holidayLabel: z.string().trim().max(60).optional().or(z.literal('')),
  note: z.string().trim().max(200).optional().or(z.literal('')),
});
export type ScheduleFareOverrideInput = z.infer<typeof scheduleFareOverrideSchema>;

const promoCodeBaseSchema = z.object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, 'Use 3-20 letters or numbers'),
    description: z.string().trim().max(160).optional().or(z.literal('')),
    discountPercent: z.coerce.number().min(1).max(100),
    maxDiscountAmount: z.coerce.number().min(0).max(1000000).optional().nullable(),
    minSpend: z.coerce.number().min(0).max(1000000).optional().nullable(),
    active: z.boolean().optional(),
    validFrom: z.string().datetime().optional().nullable().or(z.literal('')),
    validTo: z.string().datetime().optional().nullable().or(z.literal('')),
  usageLimit: z.coerce.number().int().min(1).max(1000000).optional().nullable(),
});
export const promoCodeCreateSchema = promoCodeBaseSchema.refine(
  (v) => !v.validFrom || !v.validTo || new Date(v.validFrom) < new Date(v.validTo),
  { message: 'validFrom must be before validTo', path: ['validTo'] },
);
export type PromoCodeCreateInput = z.infer<typeof promoCodeBaseSchema>;
export const promoCodeUpdateSchema = promoCodeBaseSchema.deepPartial();
export type PromoCodeUpdateInput = z.infer<typeof promoCodeUpdateSchema>;

export const holdSeatsSchema = z.object({
  scheduleId: z.string().min(1),
  seatIds: z.array(z.string().min(1)).min(1, 'Select at least one seat').max(12),
});
export type HoldSeatsInput = z.infer<typeof holdSeatsSchema>;

export const releaseSeatsSchema = holdSeatsSchema;
export type ReleaseSeatsInput = z.infer<typeof releaseSeatsSchema>;

export const passengerSchema = z
  .object({
    fullName: nameSchema,
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
    gender: genderSchema,
    nicPassport: z.string().trim().max(30).optional().or(z.literal('')),
    seatId: z.string().optional(),
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide an email or phone number for this passenger',
    path: ['email'],
  });
export type PassengerInput = z.infer<typeof passengerSchema>;

export const bookingCreateSchema = z
  .object({
    scheduleId: z.string().min(1),
    seatIds: z.array(z.string().min(1)).min(1).max(DEFAULT_MAX_SEATS_PER_BOOKING),
    passengers: z.array(passengerSchema).min(1).max(DEFAULT_MAX_SEATS_PER_BOOKING),
    contactEmail: optionalEmailSchema,
    contactPhone: optionalPhoneSchema,
    promoCode: z.string().trim().toUpperCase().max(20).optional().or(z.literal('')),
  })
  .refine((v) => Boolean(v.contactEmail || v.contactPhone), {
    message: 'Provide a contact email or phone number',
    path: ['contactEmail'],
  })
  .refine((v) => v.passengers.length === v.seatIds.length, {
    message: 'Provide passenger details for every selected seat',
    path: ['passengers'],
  });
export type BookingCreateInput = z.infer<typeof bookingCreateSchema>;

export const bookingLookupSchema = z
  .object({
    reference: z.string().trim().toUpperCase().min(4, 'Enter your booking reference').max(32),
    email: optionalEmailSchema,
    phone: optionalPhoneSchema,
  })
  .refine((v) => Boolean(v.email || v.phone), {
    message: 'Provide the email or phone used for booking',
    path: ['email'],
  });
export type BookingLookupInput = z.infer<typeof bookingLookupSchema>;

export const cancelBookingSchema = z.object({
  reason: z.string().trim().max(300).optional().or(z.literal('')),
});
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const sandboxPaymentCompleteSchema = z.object({
  outcome: z.enum(['success', 'failure']),
});
export type SandboxPaymentCompleteInput = z.infer<typeof sandboxPaymentCompleteSchema>;

export const contactMessageSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(2000),
});
export type ContactMessageInput = z.infer<typeof contactMessageSchema>;

export const settingsUpdateSchema = z.object({
  holdMinutes: z.coerce.number().int().min(1).max(60),
  maxSeatsPerBooking: z.coerce.number().int().min(1).max(10),
  bookingFee: z.coerce.number().min(0).max(1000),
  companyName: z.string().trim().min(2).max(80),
  supportEmail: emailSchema,
  supportPhone: phoneSchema,
  journeyReminderHours: z.coerce.number().int().min(1).max(72),
});
export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;

export const userAdminUpdateSchema = z.object({
  role: roleSchema.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
});
export type UserAdminUpdateInput = z.infer<typeof userAdminUpdateSchema>;

export const ticketVerifySchema = z.object({
  code: z.string().trim().min(6).max(200),
});
export type TicketVerifyInput = z.infer<typeof ticketVerifySchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const busSearchQuerySchema = z.object({
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  date: dateString,
  passengers: z.coerce.number().int().min(1).max(10).default(1),
});
export type BusSearchQuery = z.infer<typeof busSearchQuerySchema>;

export const paymentInitiateSchema = z.object({
  bookingId: z.string().min(1),
});
export type PaymentInitiateInput = z.infer<typeof paymentInitiateSchema>;

export const refundSchema = z.object({
  amount: z.coerce.number().min(0).optional(),
  reason: z.string().trim().max(300).optional().or(z.literal('')),
});
export type RefundInput = z.infer<typeof refundSchema>;
