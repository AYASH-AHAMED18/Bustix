# Bustix — Premium Bus Ticket Booking System

Monorepo for a premium bus reservation platform: Next.js (App Router) customer site with React Three Fiber 3D interactive bus interior, automatic seat generation, and a separate admin dashboard, backed by NestJS + PostgreSQL (Prisma), Redis (seat holds, Socket.IO), JWT auth with refresh tokens, CSRF, sandbox/PayHere payment integration, QR tickets, BullMQ jobs.

## Stack

- Web: Next.js 14, React, TypeScript, Tailwind, TanStack Query, Zustand, Recharts, @react-three/fiber + drei, Socket.IO client
- API: NestJS 10, class-validator + zod, JWT, Passport, Swagger
- Data: PostgreSQL 16 + Prisma, Redis 7
- Payments: sandbox (built-in) or PayHere (see `.env.example`)
- Tests: Jest (API units), Playwright (e2e, planned)

## Quick start

1. Start PostgreSQL (port 5433) and Redis (port 6380) — see `docs/setup-guide.md`.
2. Copy `.env.example` to `.env`, adjust secrets.
3. `pnpm install`
4. `pnpm db:migrate && pnpm db:seed`
5. `pnpm dev:api` (http://localhost:4000) and `pnpm dev:web` (http://localhost:3000)

Dev accounts: admin@bustix.lk/Admin@12345, manager@bustix.lk/Manager@12345, staff@bustix.lk/Staff@12345, customer@bustix.lk/Customer@12345.

## Commands

- `pnpm typecheck`, `pnpm test:api`, `pnpm test:packages`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm build`

## Docs

`docs/architecture.md`, `docs/api-documentation.md`, `docs/database-design.md`, `docs/setup-guide.md`
