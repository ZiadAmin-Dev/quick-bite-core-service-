# ADR 0002 — Standalone services (one project per service)

## Context
The blueprint (§7.1) defines six services with distinct responsibilities, scaling needs and security boundaries. Payment gateway credentials must be isolated to `payment`; each service owns its database and deployment unit. The goal is backend engineering with clear, enforceable service boundaries — not a shared-runtime monorepo.

## Options
- **One modular monolith / `apps/*` monorepo** — one repo with shared runtime packages; simpler locally, but couples services and blurs ownership of databases and secrets.
- **Standalone services, one project per folder** — each service (`quick-bite-core-service`, `payment`, `ordering`, `delivery`, `notification`, `insights`) is a self-contained project with its own `src/`, `package.json`, database and secrets; shared `.proto` / event schemas live in a versioned `contracts/` folder.

## Decision
**Standalone services.** Each service is a whole service alone, laid out like a standalone backend project:

```text
quick-bite-core-service/                  src/app/<module>/{controller,service,entity,dto,repository,*.routes.ts,*.errors.ts}
                              src/lib/  src/pkg/  src/migrations/  docs/  package.json  tsconfig.json  .env.example
payment/                      same shape; owns the gateway API key and its own database
ordering/ delivery/ notification/ insights/   same shape
contracts/                    versioned .proto files + event schemas shared by reference
```

**Login, authentication, roles, permissions and authorization live inside `quick-bite-core-service`** (modules `identity` + `memberships`) — not in a separate auth microservice. Reasons: every authorization check needs tenant, membership and restaurant/branch scope data on the hot path; creating a tenant + owner membership + restaurant + branch must stay in one ACID transaction; BOLA/tenant isolation is easiest to prove when the guard and the rows share one database (RLS `SET LOCAL`, automated tests); and there is no independent scaling, failure-isolation or secret-isolation reason to split auth (the payment gateway key, by contrast, belongs only in `payment`). Six services, not seven.

Other services still authorize their own operations using `quick-bite-core-service` permissions + scope via a gRPC `Authorize` call with deadline and short-lived cache, plus membership-revocation propagation so IAM-05 "revoke immediately" holds — a contract detail, not a reason to split the service.

Payment gateway API keys live **only** in `payment` (§8.3, §13). Services talk over REST/HTTPS, gRPC with deadlines, and domain events through the broker; no service reads another service's database or imports another service's repository (§7.4, §9.1).

## Consequences
- Clear ownership of schemas, migrations, secrets and dependencies per service; a failure or change in one service cannot silently touch another's tables.
- Integration requires explicit contracts (`contracts/`) and service-to-service auth/timeouts from the start.
- Build order: `quick-bite-core-service` first (people, access control, restaurants, branches, menus, products — **no carts or orders**), then `ordering` as a separate service that consumes `quick-bite-core-service`'s read-only catalog gRPC API, then `payment`, `notification`, `delivery`, `insights` (§22). No monolith-first phase.
- DevOps (Docker/Compose, CI/CD) is deferred until all services are built and tested (§1, §18).

## Revisit when
A shared runtime concern becomes genuinely cross-cutting enough to justify a versioned internal package, or team/deployment constraints change.
