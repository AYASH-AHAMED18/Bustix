export const APP_NAME = 'Bustix';
export const CURRENCY = 'LKR';
export const TIMEZONE = 'Asia/Colombo';
export const TIMEZONE_OFFSET_MINUTES = 330; // UTC+05:30, no DST

export const DEFAULT_SEAT_HOLD_MINUTES = 10;
export const DEFAULT_MAX_SEATS_PER_BOOKING = 6;
export const DEFAULT_BOOKING_FEE = 0;

export type RoleName = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'BOOKING_STAFF' | 'CUSTOMER';
export const ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF', 'CUSTOMER'];

export const ADMIN_ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BOOKING_STAFF'];
export const MANAGEMENT_ROLES: RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

export const ROLE_LABELS: Record<RoleName, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  BOOKING_STAFF: 'Booking Staff',
  CUSTOMER: 'Customer',
};

export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard:view',
  BUS_MANAGE: 'buses:manage',
  ROUTE_MANAGE: 'routes:manage',
  SCHEDULE_MANAGE: 'schedules:manage',
  PRICING_MANAGE: 'pricing:manage',
  BOOKING_VIEW: 'bookings:view',
  BOOKING_MANAGE: 'bookings:manage',
  PAYMENT_VIEW: 'payments:view',
  PAYMENT_REFUND: 'payments:refund',
  PASSENGER_VIEW: 'passengers:view',
  TICKET_VERIFY: 'tickets:verify',
  USER_MANAGE: 'users:manage',
  ROLE_MANAGE: 'roles:manage',
  REPORT_VIEW: 'reports:view',
  SETTINGS_MANAGE: 'settings:manage',
  AUDIT_VIEW: 'audit:view',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_DEFINITIONS: { code: PermissionCode; description: string }[] = [
  { code: PERMISSIONS.DASHBOARD_VIEW, description: 'View the admin dashboard' },
  { code: PERMISSIONS.BUS_MANAGE, description: 'Create, update, activate and archive buses' },
  { code: PERMISSIONS.ROUTE_MANAGE, description: 'Create, update and archive routes' },
  { code: PERMISSIONS.SCHEDULE_MANAGE, description: 'Create, update and cancel schedules' },
  { code: PERMISSIONS.PRICING_MANAGE, description: 'Manage fares, overrides and promo codes' },
  { code: PERMISSIONS.BOOKING_VIEW, description: 'View bookings and passengers' },
  { code: PERMISSIONS.BOOKING_MANAGE, description: 'Cancel bookings and manage passenger bookings' },
  { code: PERMISSIONS.PAYMENT_VIEW, description: 'View payments and transactions' },
  { code: PERMISSIONS.PAYMENT_REFUND, description: 'Issue refunds for payments' },
  { code: PERMISSIONS.PASSENGER_VIEW, description: 'View passenger manifests' },
  { code: PERMISSIONS.TICKET_VERIFY, description: 'Verify digital tickets' },
  { code: PERMISSIONS.USER_MANAGE, description: 'Manage user accounts, statuses and roles' },
  { code: PERMISSIONS.ROLE_MANAGE, description: 'Manage role permissions' },
  { code: PERMISSIONS.REPORT_VIEW, description: 'View and export reports' },
  { code: PERMISSIONS.SETTINGS_MANAGE, description: 'Manage system settings' },
  { code: PERMISSIONS.AUDIT_VIEW, description: 'View audit logs' },
];

export const ROLE_PERMISSIONS: Record<RoleName, PermissionCode[]> = {
  SUPER_ADMIN: PERMISSION_DEFINITIONS.map((p) => p.code),
  ADMIN: PERMISSION_DEFINITIONS.map((p) => p.code).filter(
    (code) => code !== PERMISSIONS.ROLE_MANAGE,
  ),
  MANAGER: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.BUS_MANAGE,
    PERMISSIONS.ROUTE_MANAGE,
    PERMISSIONS.SCHEDULE_MANAGE,
    PERMISSIONS.PRICING_MANAGE,
    PERMISSIONS.BOOKING_VIEW,
    PERMISSIONS.BOOKING_MANAGE,
    PERMISSIONS.PAYMENT_VIEW,
    PERMISSIONS.PASSENGER_VIEW,
    PERMISSIONS.TICKET_VERIFY,
    PERMISSIONS.REPORT_VIEW,
  ],
  BOOKING_STAFF: [
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.BOOKING_VIEW,
    PERMISSIONS.BOOKING_MANAGE,
    PERMISSIONS.PASSENGER_VIEW,
    PERMISSIONS.TICKET_VERIFY,
  ],
  CUSTOMER: [],
};

export type BusType = 'NORMAL' | 'SEMI_LUXURY' | 'LUXURY' | 'AC_SEMI_LUXURY' | 'AC_LUXURY';
export const BUS_TYPES: BusType[] = ['NORMAL', 'SEMI_LUXURY', 'LUXURY', 'AC_SEMI_LUXURY', 'AC_LUXURY'];
export const BUS_TYPE_LABELS: Record<BusType, string> = {
  NORMAL: 'Normal',
  SEMI_LUXURY: 'Semi Luxury',
  LUXURY: 'Luxury',
  AC_SEMI_LUXURY: 'AC Semi Luxury',
  AC_LUXURY: 'AC Luxury',
};
export const BUS_TYPE_HAS_AC: Record<BusType, boolean> = {
  NORMAL: false,
  SEMI_LUXURY: false,
  LUXURY: false,
  AC_SEMI_LUXURY: true,
  AC_LUXURY: true,
};
export const BUS_TYPE_IS_LUXURY: Record<BusType, boolean> = {
  NORMAL: false,
  SEMI_LUXURY: false,
  LUXURY: true,
  AC_SEMI_LUXURY: false,
  AC_LUXURY: true,
};

export type SeatingTemplate = 'STANDARD_2_2' | 'LUXURY_2_1';
export const SEATING_TEMPLATES: SeatingTemplate[] = ['STANDARD_2_2', 'LUXURY_2_1'];
export const SEATING_TEMPLATE_LABELS: Record<SeatingTemplate, string> = {
  STANDARD_2_2: '2 + 2 Standard',
  LUXURY_2_1: '2 + 1 Luxury',
};

export type SeatCategory = 'STANDARD' | 'PREMIUM';
export type SeatSide = 'LEFT' | 'RIGHT';
export const SEAT_CATEGORIES: SeatCategory[] = ['STANDARD', 'PREMIUM'];
export const SEAT_CATEGORY_LABELS: Record<SeatCategory, string> = {
  STANDARD: 'Standard',
  PREMIUM: 'Premium (single seat)',
};

export const DEFAULT_AMENITIES: { name: string; icon: string }[] = [
  { name: 'Air Conditioning', icon: 'snowflake' },
  { name: 'WiFi', icon: 'wifi' },
  { name: 'USB Charging', icon: 'plug' },
  { name: 'Reclining Seats', icon: 'armchair' },
  { name: 'Reading Light', icon: 'lightbulb' },
  { name: 'Entertainment', icon: 'tv' },
  { name: 'Refreshments', icon: 'cup-soda' },
  { name: 'Luggage Space', icon: 'luggage' },
  { name: 'CCTV', icon: 'camera' },
  { name: 'Blanket', icon: 'bed' },
  { name: 'On-board Toilet', icon: 'toilet' },
];

export const SEAT_STATUS_COLORS = {
  AVAILABLE: '#22A06B',
  BOOKED: '#D64545',
  SELECTED: '#7041A6',
  HELD: '#D98E04',
} as const;

export const BRAND = {
  purpleDeep: '#542B78',
  purple: '#7041A6',
  purpleLight: '#A98BCB',
  purpleSoft: '#EEE6F5',
  brownDeep: '#65432F',
  brown: '#896247',
  brownLight: '#B99476',
  brownSoft: '#F1E8E0',
  ink: '#241D2A',
  inkSecondary: '#77717D',
  inkMuted: '#A7A1AC',
  bgSoft: '#FAF9FC',
  surface: '#F4F1F8',
} as const;

export const BOOKING_REFERENCE_PREFIX = 'BTX';
export const TICKET_QR_PREFIX = 'BUSTIX-TKT-V1';
