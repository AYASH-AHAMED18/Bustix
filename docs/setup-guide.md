# Setup Guide

Prerequisites: Node 20+, pnpm 9, PostgreSQL 16, Redis 7.

Local PostgreSQL on port 5433: create data dir with `initdb -U bus`, start with `pg_ctl -D .dev/pgdata -o "-p 5433 -k /tmp -c listen_addresses=127.0.0.1" start`, create `bus_booking` and `bus_booking_test` databases. Redis on port 6380: `.dev/bin/redis-server --port 6380 --daemonize no --save "" --appendonly no`.

Copy `.env.example` to `.env` and set `DATABASE_URL=postgresql://bus@127.0.0.1:5433/bus_booking?schema=public`, `DATABASE_URL_TEST=...bus_booking_test...`, `REDIS_URL=redis://127.0.0.1:6380`, and strong JWT secrets.

Then: `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev:api`, `pnpm dev:web`. Tests: `pnpm test:api`.

Docker Compose (root) provides PostgreSQL 16, Redis 7, API, and web using the Dockerfiles in `infrastructure/docker/`. Live PayHere credentials must be supplied via `.env`; otherwise sandbox mode is used.
