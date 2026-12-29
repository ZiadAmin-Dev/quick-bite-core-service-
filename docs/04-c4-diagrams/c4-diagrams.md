# C4 Diagrams — `quick-bite-core-service`

Status: drafted · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§7, §16)

`quick-bite-core-service` is a **standalone project** with its own database and secrets (§7.2, ADR 0002). **API gateway, Docker/Compose, CI/CD, monitoring and deployment infrastructure are deferred** until all six services are built and tested (blueprint §1, §18).

## Level 1 — System Context

```mermaid
flowchart LR
    C["Customer web client"] --> MP["quick-bite-core-service"]
    O["Owner / Restaurant / Branch Manager / Staff"] --> MP
    A["Platform Admin web"] --> MP
    OR["ordering service (read-only gRPC client)"] --> MP
```

| Actor | Uses `quick-bite-core-service` for |
|---|---|
| Customer | Register/login, profile, addresses, browse branch menus |
| Owner / Manager / Staff | Restaurant & branch setup, members, menus, products, availability |
| Platform Admin | Approve/reject/suspend tenants, base config |
| `ordering` service | `Catalog.GetBranch`, `Catalog.QuoteCart` — catalog facts only; **no orders here** |

## Level 2 — Container (`quick-bite-core-service`)

```mermaid
flowchart LR
    C["Clients / Admin"] --> MP["quick-bite-core-service<br/>standalone NestJS service"]
    OR["ordering service"] -- "gRPC: GetBranch, QuoteCart" --> MP
    MP --> DB[("quick-bite-core-service Postgres<br/>identity / memberships / tenancy / catalog")]
    MP --> R[("Redis<br/>refresh-token deny list, rate limits")]
    MP -. "domain events (Phase 3-4)" .-> OR
```

- **Own database**, with one Postgres schema per module (`identity`, `memberships`, `tenancy`, `catalog`); no other service reads it.
- **Redis**: refresh-token rotation/revocation deny list (access tokens are stateless JWT — no server-side sessions) and rate limiting; cache-aside menu arrives in Phase 7.
- **Deferred backend dependencies:** RabbitMQ (events, Phase 4), Elasticsearch (Phase 7), object storage for images/documents.
- **Deferred with DevOps:** API gateway, Docker/Compose, CI/CD, Loki/Prometheus/Jaeger (§18).

## Level 3 — Component (inside `quick-bite-core-service`)

```mermaid
flowchart TB
    subgraph APP["src/app/ — business modules"]
        CTL["controller/<br/>HTTP handlers + DTO validation"]
        SVC["service/<br/>use cases + transactions"]
        ENT["entity/<br/>domain classes + enums"]
        REPO["repository/<br/>Knex queries + row mappers"]
        CTL --> SVC
        SVC --> ENT
        SVC --> REPO
    end
    subgraph LIB["src/lib/ — application glue"]
        GUARD["guards / rbac / knex / config / correlation / error / events / logger / di"]
    end
    subgraph PKG["src/pkg/ — pure providers"]
        PROV["cache / messaging / email / utils (framework-agnostic)"]
    end
    APP --> LIB
    LIB --> PKG
```

Modules under `src/app/`: `identity`, `memberships`, `tenancy`, `catalog`.

Import rules (§16.1, ADR 0003): `src/app/` → `src/lib/` → `src/pkg/`, downward only. `src/pkg/` never reads env or imports framework code; `src/lib/` never imports domain entities/DTOs/controllers from `src/app/` (except DI wiring); a module never imports another module's repository — cross-module reads go through services or events.
