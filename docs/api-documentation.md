# API Documentation (summary)

Base URL: `http://localhost:3000/api/v1/...` (browser calls `/api/...`).

Envelope: `{success:true,data,meta}`; errors `{success:false,error:{code,message,details}}`.

Auth: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/change-password`, `POST /auth/forgot-password`, `POST /auth/reset-password`. CSRF: unsafe methods require `x-csrf-token` matching `bt_csrf` cookie; login/register/refresh/forgot/reset and payment webhook are exempt.

Buses/routes/schedules: `GET /buses`, `POST /buses` (admin), `GET /routes`, `POST /routes` (admin), `GET /schedules/search?from=&to=&date=`, `GET /schedules/:id`, `GET /schedules/:id/seats`, seat layout preview `POST /admin/buses/seat-layout/preview`, admin CRUD for buses/routes/schedules (see controllers for exact paths).

Seat holds & bookings: `POST /seat-locks/hold`, `POST /bookings`, `GET /bookings?status=&search=&page=&pageSize=`, `GET /bookings/:id`, `POST /bookings/:id/cancel`.

Payments: `GET /payments/config`, `POST /payments/initiate` (`{bookingId}`), `GET /payments/:id/status`, sandbox `POST /payments/:id/sandbox-complete`, admin refund `POST /admin/payments/:id/refund`, `POST /admin/payments/:id/mark-refunded`, webhooks `POST /payments/webhook/sandbox` and `POST /payments/webhook/payhere`.

Tickets: `GET /tickets/booking/:bookingId`, `GET /tickets/booking/:bookingId/pdf`, `POST /tickets/verify`.

Notifications: `GET /notifications` (`{items, unreadCount}`), `PATCH /notifications/:id/read`, `POST /notifications/read-all`.

Reports/admin: `GET /admin/reports/dashboard`, `GET /admin/reports/summary?from=&to=`, `GET /admin/reports/export?type=&from=&to=`, `GET /admin/users`, `GET /admin/roles`, `GET /admin/permissions`, `GET /admin/audit-logs?search=&entity=`, contact messages `GET /admin/contact-messages`, pricing `GET /admin/fares`, `GET /admin/schedule-fares`, `GET /admin/promo-codes`, quote `GET /pricing/quote`.
