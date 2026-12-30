# Database Design

PostgreSQL + Prisma; timestamps stored in UTC, displayed in Asia/Colombo.

Models: Role, Permission, RolePermission, User, Bus, BusAmenity, Seat (permanent bus layout) + SeatLayout metadata, Route, RouteStop, Schedule, ScheduleSeat (per-schedule inventory), Fare, ScheduleFareOverride, PromoCode, Booking, BookingPassenger (price snapshot, fees, promo, totals), SeatHold, Payment + PaymentTransaction (idempotent, statuses PENDING/SUCCESS/FAILED/REFUNDED/REFUND_PENDING/CANCELLED), Ticket, Notification, AuditLog, ContactMessage.

Invariants: a schedule seat has at most one confirmed booking (transactional checks); booking creation re-validates seats; cancellation releases seats and processes refunds (sandbox settles instantly, PayHere records REFUND_PENDING); fares are snapshotted at booking creation.
