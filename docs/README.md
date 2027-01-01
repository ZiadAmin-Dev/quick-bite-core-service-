# Documentation — `quick-bite-core-service`

This folder holds the design documentation for the **`quick-bite-core-service` standalone service**.

**Strict scope:** customers, users, admins, restaurant members, branch members (RBAC), restaurants, branches, menus, products, product categories, and per-branch product prices/availability.

**Not in this service:** carts, orders, order status, payments/gateway keys, deliveries, notifications, insights. Those belong to `ordering`, `payment`, `delivery`, `notification` and `insights` (blueprint §7.1, §8.1).

**Sequencing rule (blueprint §1, §18):** no deployment and no DevOps work until all six services are built and tested. Backend engineering only for now; DevOps is postponed, not cancelled.

Source of truth: [`../food-delivery-platform-blueprint.md`](../food-delivery-platform-blueprint.md) · Architecture decisions: [ADR 0002](09-adr/0002-standalone-services.md) and [ADR 0003](09-adr/0003-service-layering.md).

## Structure

Order follows the blueprint's "Documentation before code" sequence (§20).

| # | Folder | Contains | Blueprint |
|---|---|---|---|
| 1 | [`01-prd/`](01-prd/) | Problem, actors, scope, priorities; P1 list frozen | §1–3 |
| 2 | [`02-use-cases/`](02-use-cases/) | Core service critical flows including failures | §3–4, §12 |
| 3 | [`03-nfr-and-capacity/`](03-nfr-and-capacity/) | Performance, consistency, capacity assumptions | §5–6 |
| 4 | [`04-c4-diagrams/`](04-c4-diagrams/) | Context, container and component diagrams | §7, §16 |
| 5 | [`05-domain-model/`](05-domain-model/) | Bounded contexts, entities, language, invariants | §2, §4, §8.1 |
| 6 | [`06-erd/`](06-erd/) | ERD for this service's database; indexes justified | §9 |
| 7 | [`07-state-machines/`](07-state-machines/) | quick-bite-core-service-owned state machines: actors, guards, transitions | §4.2, §8.1 |
| 8 | [`08-api-contracts/`](08-api-contracts/) | REST contracts ([`rest/`](08-api-contracts/rest/)), `.proto` (gRPC), event catalog (AsyncAPI) | §12, §10.2 |
| 9 | [`09-adr/`](09-adr/) | Architecture Decision Records: Context, Options, Decision, Consequences, Revisit when | §20, §21 |
| 10 | [`10-test-plan-and-slos/`](10-test-plan-and-slos/) | Test plan and SLOs | §5, §17 |
| — | [`learning-labs/`](learning-labs/) | "Break it, then fix it" experiments with numbers | §23 |

### `08-api-contracts/` subfolders

- `rest/` — OpenAPI documents for P1 endpoints
- `grpc/` — shared `.proto` contracts (`Catalog.GetBranch`, `Catalog.QuoteCart`)
- `events/` — event schemas and AsyncAPI catalog

## Written documents

| # | Document | Status |
|---|---|---|
| 1 | [`01-prd/prd.md`](01-prd/prd.md) | Done — quick-bite-core-service P1 list frozen |
| 2 | [`02-use-cases/use-cases.md`](02-use-cases/use-cases.md) | Done — quick-bite-core-service flows + failures |
| 3 | [`03-nfr-and-capacity/nfr-and-capacity.md`](03-nfr-and-capacity/nfr-and-capacity.md) | Done — targets + assumptions |
| 4 | [`04-c4-diagrams/c4-diagrams.md`](04-c4-diagrams/c4-diagrams.md) | Done — L1/L2/L3 |
| 5 | [`05-domain-model/domain-model.md`](05-domain-model/domain-model.md) | Done — contexts, language, invariants |
| 6 | [`06-erd/erd.md`](06-erd/erd.md) (index) · [`identity-erd.md`](06-erd/identity-erd.md) · [`memberships-erd.md`](06-erd/memberships-erd.md) · [`tenancy-catalog-erd.md`](06-erd/tenancy-catalog-erd.md) · [`database-schema.md`](06-erd/database-schema.md) | Done — 3 drawn ERDs with per-column explanations + physical schema |
| 7 | [`07-state-machines/state-machines.md`](07-state-machines/state-machines.md) | Done — tenant, branch, availability |
| 8 | [`08-api-contracts/rest/README.md`](08-api-contracts/rest/README.md) | Done — 7 domain contract docs covering all endpoints |
| 9 | [`09-adr/`](09-adr/) | 6 of 11 first ADRs done (see below) |

## Status

**Phase 0 docs 1–7 for `quick-bite-core-service`: complete**, REST contracts (doc 8) written. `08-api-contracts/grpc/` and `events/`, plus doc 10, remain placeholders until implementation reaches them. Runbooks are deferred to the DevOps phase.

### Implementation status (current code)

Implemented so far: **foundation + health only** — no feature modules or DB migrations yet (schema design is approved/pending implementation).

- Bootstrap: `src/app.ts` (`createApp()` factory), `src/server.ts` (SIGINT/SIGTERM graceful shutdown), `src/app.module.ts` (`CorrelationMiddleware`)
- Shared infra (`src/lib`): validated `env`, colored dev logger (`pino-pretty`) / JSON prod logger, RFC 9457 `GlobalExceptionFilter`, `AppValidationPipe` (multi-field `FieldValidationError`), `ResponseInterceptor`, cursor pagination, `@Cacheable`, `@Idempotent`, `pingDb`, `pingRedis`, `AccessTokenGuard`, `assertPermission`, UUIDv7, strict IoC via `TOKENS`
- Pure providers (`src/pkg`): `ICacheProvider` / `RedisCacheProvider`
- Health endpoints: `/v1/health`, `/live`, `/db`, `/redis`, `/ready` (see [`08-api-contracts/rest/health.md`](08-api-contracts/rest/health.md))
- GitHub: `https://github.com/ZiadAmin-Dev/quick-bite-core-service-` (branch `main`)
- Tests: 50 passing (`npm test`), typecheck + build clean

## ADRs

Written: [0001 stack](09-adr/0001-stack.md) · [0002 standalone services](09-adr/0002-standalone-services.md) · [0003 service layering](09-adr/0003-service-layering.md) · [0004 authentication](09-adr/0004-authentication.md) · [0005 tenancy isolation](09-adr/0005-tenancy-isolation.md) · [0006 cursor pagination](09-adr/0006-cursor-pagination.md).

Still to write (§20): broker · database per service · saga style · per-country cells · why sharding is a lab.
