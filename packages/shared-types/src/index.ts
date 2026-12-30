import type {
  BusType,
  PermissionCode,
  RoleName,
  SeatCategory,
  SeatingTemplate,
  SeatSide,
} from '@bustix/shared-config';

export type { BusType, PermissionCode, RoleName, SeatCategory, SeatingTemplate, SeatSide };

export type BusStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type RouteStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type ScheduleStatus = 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type SeatStatus = 'AVAILABLE' | 'HELD' | 'BOOKED' | 'BLOCKED';
export type PassengerGender = 'MALE' | 'FEMALE';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED' | 'REFUND_PENDING' | 'CANCELLED';
export type PaymentProviderName = 'PAYHERE' | 'SANDBOX';

export type NotificationType =
  | 'BOOKING_CONFIRMED'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_EXPIRED'
  | 'JOURNEY_REMINDER'
  | 'SCHEDULE_CHANGE'
  | 'SCHEDULE_CANCELLED'
  | 'REFUND_PROCESSED'
  | 'WELCOME'
  | 'PASSWORD_RESET'
  | 'GENERAL';

export interface ApiEnvelope<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  message?: string;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  gender: string | null;
  role: RoleName;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  permissions?: PermissionCode[];
  _count?: { bookings: number };
}

export interface AuthResponseDto {
  user: UserDto;
  accessToken: string;
  csrfToken: string;
}

export interface BusAmenityDto {
  id: string;
  name: string;
  icon: string | null;
}

export interface SeatLayoutMetaDto {
  id: string;
  busId: string;
  template: SeatingTemplate;
  totalSeats: number;
  rows: number;
  leftSeats: number;
  aisleSeats: number;
  rightSeats: number;
  lengthM: number;
  widthM: number;
  aisleWidthM: number;
  rowPitchM: number;
  version: number;
  generatedAt: string;
}

export interface SeatDto {
  id: string;
  busId: string;
  seatNumber: string;
  seatLetter: string;
  row: number;
  column: number;
  side: SeatSide;
  category: SeatCategory;
  x: number;
  z: number;
  isActive: boolean;
}

export interface BusDto {
  id: string;
  name: string;
  registrationNumber: string;
  busType: BusType;
  operatorName: string;
  totalSeats: number;
  seatingTemplate: SeatingTemplate;
  status: BusStatus;
  description: string | null;
  images: string[];
  amenities: BusAmenityDto[];
  createdAt: string;
  updatedAt: string;
  seatLayout?: SeatLayoutMetaDto | null;
  activeSeats?: number;
  upcomingSchedules?: number;
  seats?: SeatDto[];
}

export interface BusSummaryDto {
  id: string;
  name: string;
  registrationNumber: string;
  busType: BusType;
  operatorName: string;
  totalSeats: number;
  seatingTemplate: SeatingTemplate;
  amenities?: BusAmenityDto[];
}

export interface RouteStopDto {
  id: string;
  name: string;
  sequence: number;
  offsetMinutes: number | null;
}

export interface RouteDto {
  id: string;
  name: string;
  origin: string;
  destination: string;
  distanceKm: number | null;
  estimatedMinutes: number;
  description: string | null;
  status: RouteStatus;
  stops: RouteStopDto[];
  createdAt: string;
  updatedAt: string;
  activeSchedules?: number;
}

export interface ScheduleDto {
  id: string;
  busId: string;
  routeId: string;
  departAt: string;
  arriveAt: string;
  status: ScheduleStatus;
  notes: string | null;
  recurringGroupId: string | null;
  createdAt: string;
  bus?: BusSummaryDto;
  route?: RouteDto;
  basePrice?: number;
  availableSeats?: number;
  totalSeats?: number;
  bookedSeats?: number;
  durationMinutes?: number;
}

export interface ScheduleSeatDto {
  scheduleSeatId: string;
  seatId: string;
  seatNumber: string;
  seatLetter: string;
  row: number;
  column: number;
  side: SeatSide;
  category: SeatCategory;
  x: number;
  z: number;
  status: SeatStatus;
  price: number;
  heldUntil: string | null;
  heldByMe: boolean;
  isActive: boolean;
  passengerGender: PassengerGender | null;
}

export interface SeatMapDto {
  schedule: ScheduleDto;
  layout: SeatLayoutMetaDto;
  seats: ScheduleSeatDto[];
  currency: string;
  holdMinutes: number;
  maxSeatsPerBooking: number;
}

export interface FareDto {
  id: string;
  routeId: string;
  busType: BusType;
  seatCategory: SeatCategory;
  basePrice: number;
  discountPercent: number;
  discountLabel: string | null;
  holidaySurchargePercent: number;
  holidayLabel: string | null;
  active: boolean;
  route?: Pick<RouteDto, 'id' | 'name' | 'origin' | 'destination' | 'status'>;
  updatedAt: string;
}

export interface ScheduleFareOverrideDto {
  id: string;
  scheduleId: string;
  seatCategory: SeatCategory;
  price: number | null;
  discountPercent: number;
  discountLabel: string | null;
  holidaySurchargePercent: number;
  holidayLabel: string | null;
  note: string | null;
}

export interface PromoCodeDto {
  id: string;
  code: string;
  description: string | null;
  discountPercent: number;
  maxDiscountAmount: number | null;
  minSpend: number | null;
  active: boolean;
  validFrom: string | null;
  validTo: string | null;
  usageLimit: number | null;
  usedCount: number;
  createdAt: string;
}

export interface QuoteItemDto {
  scheduleSeatId: string;
  seatId: string;
  seatNumber: string;
  category: SeatCategory;
  basePrice: number;
  discountPercent: number;
  discountAmount: number;
  holidaySurchargePercent: number;
  surchargeAmount: number;
  price: number;
}

export interface FareQuoteDto {
  items: QuoteItemDto[];
  subtotal: number;
  discountAmount: number;
  surchargeAmount: number;
  promoDiscount: number;
  promoCode: string | null;
  bookingFee: number;
  total: number;
  currency: string;
}

export interface SeatHoldDto {
  id: string;
  scheduleSeatId: string;
  seatId: string;
  seatNumber: string;
  userId: string | null;
  expiresAt: string;
}

export interface BookingPassengerDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  gender: string | null;
  nicPassport: string | null;
  seatNumber: string;
  scheduleSeatId: string;
  seatId: string;
  price: number;
  seatCategory: SeatCategory;
}

export interface PaymentTransactionDto {
  id: string;
  paymentId: string;
  type: string;
  status: string;
  amount: number;
  providerTxnId: string | null;
  reference: string | null;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  bookingId: string;
  userId: string | null;
  provider: PaymentProviderName;
  amount: number;
  currency: string;
  status: PaymentStatus;
  providerRef: string | null;
  checkoutUrl: string | null;
  failureReason: string | null;
  paidAt: string | null;
  refundedAmount: number;
  createdAt: string;
  transactions?: PaymentTransactionDto[];
}

export interface TicketDto {
  id: string;
  bookingId: string;
  ticketNumber: string;
  verificationCode: string;
  issuedAt: string;
  qrDataUrl?: string;
}

export interface TicketVerificationDto {
  valid: boolean;
  reason?: string;
  ticketNumber: string;
  bookingReference: string;
  bookingStatus: BookingStatus;
  passengerNames: string[];
  seatNumbers: string[];
  busName: string;
  registrationNumber: string;
  routeName: string;
  origin: string;
  destination: string;
  departAt: string;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  verifiedAt: string;
}

export interface BookingDto {
  id: string;
  reference: string;
  userId: string | null;
  scheduleId: string;
  status: BookingStatus;
  seatsCount: number;
  subtotal: number;
  discountAmount: number;
  surchargeAmount: number;
  promoDiscount: number;
  promoCode: string | null;
  bookingFee: number;
  totalAmount: number;
  currency: string;
  contactEmail: string;
  contactPhone: string;
  expiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  refundAmount: number;
  createdAt: string;
  schedule?: ScheduleDto;
  passengers: BookingPassengerDto[];
  payment?: PaymentDto | null;
  ticket?: TicketDto | null;
  user?: Pick<UserDto, 'id' | 'email' | 'fullName'>;
  /** Returned only once when a guest booking is created or recovered via lookup. */
  guestAccessToken?: string;
}

export interface NotificationDto {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface FareCalculationRules {
  basePrice: number;
  discountPercent: number;
  discountLabel: string | null;
  holidaySurchargePercent: number;
  holidayLabel: string | null;
}

export interface DashboardOverviewDto {
  totalBuses: number;
  activeBuses: number;
  totalRoutes: number;
  activeSchedules: number;
  todaysBookings: number;
  totalPassengers: number;
  availableSeatsToday: number;
  occupancyRate: number;
  totalRevenue: number;
  totalCustomers: number;
  pendingBookings: number;
  cancelledBookings: number;
  bookingTrend: { date: string; bookings: number; revenue: number }[];
  recentBookings: BookingDto[];
  upcomingDepartures: ScheduleDto[];
  popularRoutes: { routeId: string; routeName: string; origin: string; destination: string; bookings: number; revenue: number }[];
  busOccupancy: { busId: string; name: string; registrationNumber: string; totalSeats: number; seatsSold: number; occupancyRate: number }[];
}

export interface ReportSummaryDto {
  range: { from: string; to: string };
  totals: {
    bookings: number;
    confirmedBookings: number;
    cancelledBookings: number;
    passengers: number;
    revenue: number;
    refunds: number;
    netRevenue: number;
    averageBookingValue: number;
  };
  daily: { date: string; bookings: number; confirmedBookings: number; cancelledBookings: number; passengers: number; revenue: number }[];
  weekly: { week: string; bookings: number; revenue: number }[];
  monthly: { month: string; bookings: number; revenue: number }[];
  routePopularity: { routeId: string; routeName: string; origin: string; destination: string; bookings: number; passengers: number; revenue: number }[];
  busOccupancy: { busId: string; name: string; registrationNumber: string; totalSeats: number; seatsSold: number; occupancyRate: number }[];
  paymentStats: { provider: string; status: PaymentStatus; count: number; amount: number }[];
}

export interface SettingsDto {
  holdMinutes: number;
  maxSeatsPerBooking: number;
  bookingFee: number;
  companyName: string;
  supportEmail: string;
  supportPhone: string;
  journeyReminderHours: number;
}

export interface PublicSettingsDto {
  companyName: string;
  supportEmail: string;
  supportPhone: string;
  holdMinutes: number;
  maxSeatsPerBooking: number;
  bookingFee: number;
  currency: string;
  paymentProvider: PaymentProviderName;
  paymentMode: 'live' | 'sandbox';
}

export interface AuditLogDto {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface ContactMessageDto {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  handled: boolean;
  createdAt: string;
}

export interface SearchResultDto {
  schedule: ScheduleDto;
  lowestPrice: number;
  availableSeats: number;
}

export interface SeatHoldBroadcast {
  scheduleId: string;
  scheduleSeatIds: string[];
  seats: { scheduleSeatId: string; seatId: string; seatNumber: string }[];
  expiresAt: string | null;
  heldByUserId?: string;
  action: 'HELD' | 'RELEASED' | 'BOOKED' | 'EXPIRED';
}

export interface PaymentInitResultDto {
  paymentId: string;
  provider: PaymentProviderName;
  mode: 'live' | 'sandbox';
  amount: number;
  currency: string;
  checkoutUrl: string | null;
  formUrl: string | null;
  formFields: Record<string, string> | null;
  sandbox?: {
    webhookUrl: string;
    fields: Record<string, string>;
    outcomeUrl: string;
  };
}
