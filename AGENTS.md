# quick-bite-core-service — Project Rules & Invariants

These rules are permanent invariants for **`quick-bite-core-service`**, the first standalone service of the Quick Bite food delivery platform. Source of truth: [`food-delivery-platform-blueprint.md`](food-delivery-platform-blueprint.md) and [`docs/`](docs/).

## 1. Workspace Boundaries & Sequencing
- All implementation lives inside this repository (`D:\Projects\quick-bite\core-service`). Other services (`ordering`, `payment`, `delivery`, `notification`, `insights`) are separate standalone projects with their own rules.
- **No deployment and no DevOps work** (Docker/Compose, CI/CD, staging, proxy/LB, monitoring infra, backups, Kubernetes) until **all six services are built and tested** (blueprint §1, §18). DevOps is postponed, not cancelled.
- Local development uses your own local Postgres and Redis via `.env` (never commit `.env`; `.env.example` is the template).
- GitHub: `https://github.com/ZiadAmin-Dev/quick-bite-core-service-` (branch `main`). Use conventional commits and keep docs in sync with code.

## 2. Strict Service Scope
- **Owns:** users, customers, admins, authentication, roles/permissions/memberships/invites (RBAC), tenants, restaurants (brands), branches, branch hours, delivery zones, menus, product categories, products, `product_branch_details`, `audit_log`.
- **Never owns:** carts, orders, order status, checkout, payments or gateway API keys, deliveries/drivers, notifications/WebSocket, insights. Those belong to other services. `ordering` consumes read-only gRPC `Catalog.GetBranch` / `Catalog.QuoteCart`.
- Login, auth, RBAC and authorization live **here**, not in a seventh auth microservice (ADR 0002).
- Customer/VIP loyalty tiers are a future extension: keep `memberships` strictly RBAC; never overload it with customer tiers.

## 3. Layering Architecture (`app` / `lib` / `pkg`)
```text
src/app/ → src/lib/ → src/pkg/     (downward only, enforced by test/architecture.spec.ts)
```
- **`src/pkg/`**: pure, framework-agnostic providers (`cache`, `utils`). MUST NOT import `src/lib` or `src/app`, MUST NOT read `process.env`, no Express/Knex concepts.
- **`src/lib/`**: application-aware infrastructure (`config`, `correlation`, `logger`, `error`, `knex`, `auth`, `di`, `http`, `cache`, `validation`, `idempotency`, `types`, `utils`). May import `src/pkg` + `src/lib/config/env`; MUST NOT import domain entities/DTOs/controllers from `src/app`, **sole exception `src/lib/di/container.ts`**.
- **`src/app/<module>/`**: `controller/`, `service/`, `entity/`, `dto/`, `repository/`, `<module>.module.ts`, `<module>.errors.ts`. May import `src/lib` and `src/pkg`. A module MUST NOT import another module's repository directly — cross-module reads go through services or events.
- Current `src/app/` contains only `health/`. Add feature modules one at a time following this layout.

## 4. Strict IoC / Dependency Injection
- **NestJS built-in DI** with `TOKENS = Symbol.for(...)` in `src/lib/di/tokens.ts`.
- `src/lib/di/container.ts` (`@Global() CoreContainerModule`) is the **composition root**: registers `TOKENS.Knex`, `TOKENS.CacheProvider` (singleton from `src/lib/cache/init.ts`), `TOKENS.Logger`, plus `APP_PIPE`, `APP_INTERCEPTOR`, `APP_FILTER`; closes Knex + Redis in `OnApplicationShutdown`.
- **Strict IoC:** inject dependencies via `@Inject(TOKENS.<Name>)` in constructors. All classes in `src/app` and `src/lib` (filters, interceptors, helpers) receive `AppLogger` via `@Inject(TOKENS.Logger)` or as a function parameter — **only `container.ts` and `server.ts` may import the `logger` singleton directly**. Never call `container.resolve()` or construct providers with `new` inside business code.
- `src/app.ts` exports `createApp(): Promise<INestApplication>` (build only — no `listen`, no signals; reusable by e2e tests). `src/server.ts` handles `SIGINT`/`SIGTERM`, graceful `app.close()`, and 10 s forced-exit guard; `bootstrap()` is guarded by `require.main === module`.

## 5. HTTP Bootstrap & Global Conventions
- `createApp()` installs `helmet()`, CORS from `env.cors.origins`, `express.json({ limit: '10mb' })`, `express.urlencoded({ extended: true })`, `cookieParser()`, and extended query parser. `AppModule.configure()` applies `CorrelationMiddleware` to `'*'`.
- Global `APP_PIPE` = `AppValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`; throws `FieldValidationError` with `errors: [{ field, message }]`).
- Global `APP_INTERCEPTOR` = `ResponseInterceptor` → `{ success: true, data, meta? }`.
- Global `APP_FILTER` = `GlobalExceptionFilter` → RFC 9457 Problem Details (`type`, `title`, `status`, `code`, `correlationId`, `errors?`); never leak stacks or secrets.
- Never accept `tenant_id`, role, permission, or price from client DTOs.

## 6. Money, IDs, Time & Database Discipline
- **IDs:** `uuid` **UUIDv7 generated in the app** (`src/lib/utils/id.ts`), never `bigint`, no DB default.
- **Money:** `bigint` integer minor units + `currency char(3)` (`EGP`/`SAR`/`AED`). Floats and decimal money are forbidden.
- **Time:** UTC `timestamptz`; every branch stores an IANA `time_zone` (`Africa/Cairo`, etc.); never hard-code offsets.
- **Tenancy:** tenant-owned rows carry `tenant_id` + `country_code`. RLS `SET LOCAL` is a second wall added in a hardening step. No partitioning in this service.
- **ORMs prohibited:** Knex over PostgreSQL only. Schema source of truth: `docs/06-erd/erd.md` + `docs/06-erd/database-schema.md`. Implement via versioned `src/migrations/` in FK-safe order: `create_schemas` → `identity` → `tenancy` → `memberships` → `catalog`; never create tables manually in Postgres.
- **Timestamps & FKs:** mutable entities get `created_at` + `updated_at`; immutable junction/append-only tables get `created_at` only. Every drawn relationship is a real FK except `invites.scope_ids uuid[]` (pre-acceptance snapshot) and `audit_log.tenant_id` (append-only must survive tenant deletion). `audit_log.actor_id` is a nullable FK → `identity.users ON DELETE SET NULL`.
- Repositories own SQL with explicit column projections and `row → entity` mappers; never start transactions. Services own transactions, short-lived, Read Committed, no external API inside a transaction, consistent lock order, retry `40P01`/`40001`.
- Every query must be supported by an index (see `database-schema.md` §4); no N+1, no unbounded `SELECT *`.

## 7. Auth, Authorization & Onboarding Invariants
- Auth (**Option C**, ADR 0004): stateless short-lived JWT access token (~15 min) + rotating refresh token with reuse detection; **both issued via `__Host-` `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies** (`Set-Cookie`, never JSON bodies) with **CSRF guard on all state-changing routes**; Bearer header also accepted for non-browser clients. Argon2id (`@node-rs/argon2`); no server-side sessions; **no `access_tokens` table** — refresh state is durable in Postgres `identity.refresh_tokens` (token hashes, `token_family_id`, `revoked_at`); Redis holds OTP/rate limits, cache, idempotency. `users.phone` is unique (nullable, E.164 normalized).
- Every check uses **permission (`resource:action`) + resource scope + `tenantStatus === 'APPROVED'`** (`assertPermission` in `src/lib/auth/rbac.ts`); code checks permissions, never role names.
- **Approval gate:** owner self-registration creates a `PENDING` tenant; login works to read status, but all tenant actions return `403 TENANT_PENDING_APPROVAL` until admin approves and activates the owner membership; `SUSPENDED` → `403 TENANT_SUSPENDED`.
- **No self-signup into a tenant.** Membership is created only by accepting a single-use `invites` token (`token_hash`, 72 h TTL) from an inviter with `member:invite` + scope; inviter cannot grant wider scope; revocation sets `REVOKED` and invalidates refresh tokens immediately.

## 8. Cache, Idempotency & Concurrency
- `@Cacheable({ ttlSeconds, userScoped })` (`src/lib/cache/with.cache.ts`): GET/HEAD only, `X-Cache: HIT/MISS`, tenant/user-scoped keys, 404 negative cache, fail-open, errors through injected logger.
- `@Idempotent({ strict, userScope, ttlSeconds })` (`src/lib/idempotency/idempotency.ts`): POST/PUT/PATCH, `Idempotency-Key`, body hash → `422 IDEMPOTENCY_KEY_REUSED`, atomic `SET NX` → `409 IDEMPOTENCY_IN_PROGRESS`, stored response replay on HIT, `X-Idempotency` header, 24 h TTL.
- State changes use optimistic conditional updates (`WHERE id = :id AND version = :version` or expected status) → `409` on 0 rows. Single-use `password_resets` / `invites` use `WHERE consumed_at IS NULL AND expires_at > now()`.

## 9. Logging & Observability
- `pino` + `createPrettyStream()` (`src/lib/logger/pretty-stream.ts`) gives colored `yyyy-mm-dd HH:MM:ss.l` output in dev; production (`NODE_ENV=production`) writes structured JSON to stdout (blueprint §15).
- Local `.env` uses `LOG_LEVEL=debug`; production uses `info`. Routine health successes = `debug`, failures = `error`; never log passwords, OTPs, tokens or full request bodies.
- `X-Correlation-ID` is created/propagated via `AsyncLocalStorage` and included in logs and RFC 9457 responses.

## 10. Testing & Verification
- Vitest (`npm test`), `vitest.config.mts` + `test/setup.ts` provide test env defaults. `test/architecture.spec.ts` enforces §3 boundaries.
- `tsconfig.json` covers `src` + `test` (`noEmit`); `tsconfig.build.json` emits `src` to `dist`.
- Before committing: `npm run typecheck && npm run build && npm test` must all pass.

## 11. Documentation
- Keep [`docs/README.md`](docs/README.md), [`docs/06-erd/`](docs/06-erd/), and [`docs/08-api-contracts/rest/`](docs/08-api-contracts/rest/) in sync with any schema or endpoint change.
- Do not document everything before code: docs 1–7 for the first slice were done first; gRPC/event contracts, test plan/SLOs, migrations, and runbooks are added as implementation reaches them.
