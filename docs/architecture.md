# Architecture

Monorepo workspaces: `apps/web` (Next.js customer + admin UI), `apps/api` (NestJS HTTP + Socket.IO), `packages/*` (shared-types, shared-config, validation, seat-layout).

Web: same-origin `/api/:path*` rewrite proxies to the API. Client data layer in `src/lib/api.ts` handles CSRF (`bt_csrf` cookie + `x-csrf-token`), access-token refresh, envelope unwrapping, and `apiPage()` normalising paginated endpoints (`data: T[]` + top-level `meta`) into `{ items, meta }`. Auth server helpers in `src/lib/auth.ts`; sockets in `src/lib/socket.ts`; seat selection Zustand store persists selected seats.

API modules: auth, users, roles, buses, seat-layout, seat-inventory, seat-locks, routes, route-stops, schedules, pricing/fares/promo-codes, bookings, booking-passengers, payments, tickets, notifications, reports, contact, audit-logs, settings, jobs.

Cross-cutting: JWT access/refresh cookies (`bt_access`, `bt_refresh`) with rotation; `bt_csrf` for double-submit CSRF (unsafe methods require header `x-csrf-token`). Guards: auth, roles. Prisma transactions with row locks for seat/booking/payment critical sections; idempotent payment confirmation/webhooks; seat holds via Redis TTL (10 min default) plus DB cleanup job.

Payments: `PAYMENT_PROVIDER=sandbox` (built-in test mode with HMAC-signed webhook signature) or `payhere` (md5sig form signature, merchant notify/callback). Without live credentials the sandbox is used.

Design: white/soft surfaces, deep purple `#542B78`, main purple `#7041A6`, brown accents; tokens in `tailwind.config.ts`, global CSS utilities (`card-surface`, `label-caps`, `field`, `glass`).
