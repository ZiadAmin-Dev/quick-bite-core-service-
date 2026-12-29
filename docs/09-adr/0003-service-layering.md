# ADR 0003 — Service layering and import rules

## Context
Each service is a standalone project with multiple domain modules (e.g. `quick-bite-core-service` has `identity`, `memberships`, `tenancy`, `catalog`). Without enforced rules, controllers accumulate business logic, repositories leak SQL upward, and modules reach into each other's data.

## Options
- **Feature folders with ad-hoc imports** — fast at first, degrades into tangled dependencies.
- **Layered / clean architecture with explicit import direction** — `controller -> service -> entity/domain <- repository`, plus technical glue (`src/lib/`) and pure providers (`src/pkg/`).

## Decision
Inside every service, use the following layout and downward-only import rules (§16.1–16.2):

```text
src/app/<module>/
  controller/  service/  entity/  dto/  repository/  *.routes.ts  *.errors.ts
src/lib/       application-aware glue (guards, rbac, knex, config, correlation, error, events, http, logger, di)
src/pkg/       pure framework-agnostic providers behind interfaces (cache, messaging, email, utils)
```

1. **`src/pkg/`** MUST NOT import from `src/lib` or `src/app`; MUST NOT read `process.env`; no framework or Knex concepts.
2. **`src/lib/`** may import `src/pkg/` + config; MUST NOT import domain entities/DTOs/controllers from `src/app/` (sole exception: the DI container wiring injectables at startup).
3. **`src/app/`** may import `src/lib/` and `src/pkg/`; a module MUST NOT import another module's repository directly — cross-module reads go through services or domain events.

Automated architecture tests enforce these rules locally (CI is deferred with DevOps).

## Consequences
- Controllers stay thin (validate → service → respond); services own transactions and authorization scope; repositories own Knex queries and row→entity mappers.
- Cross-service access never bypasses public interfaces or events.
- Full layering for all `quick-bite-core-service` modules (`identity`, `memberships`, `tenancy`, `catalog`); simple CRUD modules may be thinner.

## Revisit when
An architecture test consistently flags a rule that fights the domain, or a new cross-cutting concern needs a different boundary.
