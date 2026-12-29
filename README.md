# `quick-bite-core-service`

System of record for identity, access control and restaurant/catalog master data in the food delivery platform (blueprint §8.1 and `docs/`).

Stack: Node.js + TypeScript + NestJS + Knex + PostgreSQL + Redis. DevOps/deployment is deferred (blueprint §1, §18); this service connects to your **local** Postgres and Redis via `.env`.

## Current state

Minimal foundation only: `src/app/health` plus shared `src/lib` and `src/pkg` infrastructure. Service modules and schema migrations are **not present yet** — see [`docs/06-erd/database-schema.md`](docs/06-erd/database-schema.md). 50 unit tests passing.

GitHub: `https://github.com/ZiadAmin-Dev/quick-bite-core-service-`

## Setup

1. `npm install`
2. Copy `.env.example` → `.env` and set `DB_PASSWORD`, `DB_NAME`, `ACCESS_SECRET`, `REFRESH_SECRET` (plus `REDIS_HOST`/`REDIS_PORT` if different; never commit `.env`).
3. `npm run dev` → HTTP API on `PORT` (default 3000), then try `GET /v1/health/ready`

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start in watch mode |
| `npm run build` / `npm start` | Compile to `dist/` and run |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Vitest unit + architecture boundary tests |
| `npm run migrate` / `migrate:status` / `migrate:rollback` | Knex migrations (no migrations present yet) |

## Layout

```text
src/app.ts         createApp() factory (no listen, no signals — reusable by tests/runners)
src/server.ts      bootstrap: createApp(), SIGINT/SIGTERM, graceful shutdown
src/app.module.ts  root module + global middleware
src/app/health/    liveness + readiness (pingDb + pingRedis)
src/lib/           config, correlation, logger, error, knex, auth, di, http, cache, validation, idempotency
src/pkg/           pure framework-agnostic providers (cache)
docs/              PRD, use cases, NFRs/capacity, C4, domain model, ERD, state machines, ADRs, REST contracts
```

Import direction (blueprint §16.1): `src/app/` → `src/lib/` → `src/pkg/`, enforced by `test/architecture.spec.ts`.

## Endpoints

- `GET /v1/health` and `GET /v1/health/live` — liveness (no dependency checks)
- `GET /v1/health/db` — Postgres only (`pingDb`; `503 DB_UNAVAILABLE`)
- `GET /v1/health/redis` — Redis only (`pingRedis`; `503 CACHE_UNAVAILABLE`)
- `GET /v1/health/ready` — combined readiness (`pingDb` + `pingRedis`)
