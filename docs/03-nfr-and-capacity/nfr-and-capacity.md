# NFRs and Capacity — `quick-bite-core-service`

Status: drafted · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§5, §6, §20)

> All numbers are **assumptions to design and load-test against**, not measurements (§6). Checkout, status-visibility and driver-location targets belong to `ordering`, `notification` and `delivery`, not this service.

## 1. Performance targets for `quick-bite-core-service`

Latencies are **percentiles, never averages** (§5.1). A sub-1 ms user request is not achievable — the network alone takes far longer.

| Operation | Target (server side unless stated) | Notes |
|---|---|---|
| Cache lookup | about 1 ms | Internal component goal (Redis) |
| Menu and restaurant browsing | p95 < 100 ms, p99 < 250 ms | `GET /v1/branches/{id}/menu` |
| Auth / permission + scope check | p95 < 50 ms | Internal target for middleware |
| `Catalog.GetBranch` / `Catalog.QuoteCart` (gRPC) | p95 < 100 ms | Called by `ordering` with a deadline |
| Search and autocomplete | p95 < 200 ms | Phase 7 (not in first slice) |

Targets owned by **other services** (not measured here): checkout p95 < 3 s / p99 < 5 s (`ordering`), status visible p95 < 2 s (`ordering`/`notification`), driver location p95 < 3 s (`delivery`).

## 2. Consistency model

| Data | Model |
|---|---|
| Users, customer addresses, memberships + scope access rows, roles/permissions, tenants, restaurants, branches, menus, products, product branch details, audit log | Strong, ACID inside `quick-bite-core-service`'s own Postgres database |
| Menu cache (Phase 7), search index | Eventual, a few seconds; invalidated by `MenuUpdated` / `ItemAvailabilityChanged` |
| Across `quick-bite-core-service` and `ordering` | Eventual via gRPC deadlines + domain events; **no shared transaction, no cross-database FK** |

Separate databases cannot share one ACID transaction; do not use two-phase commit (§5.2).

## 3. Other qualities

| Quality | Target |
|---|---|
| Availability (browse and master-data path) | 99.9% ≈ 43 min downtime per 30 days |
| Durability | No confirmed user, membership or catalog change lost (RPO/RTO and restore drills deferred with DevOps) |
| Scalability | Stateless service, scale horizontally, handle 10x average traffic |
| Security | See §13 of blueprint; BOLA/tenant isolation is the top risk |
| Maintainability | Enforced `app → lib → pkg` boundaries, automated architecture tests, documented decisions |
| Observability | Every request traceable end to end by one ID (`X-Correlation-ID`); stdout structured JSON logs |
| Localization | Arabic (RTL) and English |
| DevOps / deployment | **Deferred** until all six services are built and tested (§1, §18) |

## 4. Capacity assumptions

Platform-wide assumptions (§6) provide the load context; the sizing below isolates what `quick-bite-core-service` stores and serves.

### 4.1 Platform traffic context (§6.1)

| Item | Calculation | Result |
|---|---|---|
| API requests/day | 200k DAU × 40 | 8M |
| Average RPS | 8M / 86,400 | ~93 |
| Lunch peak (30% of day in 2 h) | 2.4M / 7,200 | ~333 RPS |
| **Design peak** (3x headroom for iftar and campaigns) | | **1,000 RPS** (850 read / 150 write) |
| Stress test | 2x design | 2,000 RPS |

Country split assumption: **Egypt 60%, Saudi 25%, UAE 15%**. Ramadan peak moves to iftar and suhoor and is sharper — a load-test scenario.

### 4.2 `quick-bite-core-service` storage and memory (§6.2, §6.4)

| Data | Assumption | Size |
|---|---|---|
| Users and addresses | 3M registered × 2 KB | ~6 GB |
| Catalog | 5k restaurants, 12k branches, 400k products × 2 KB | ~1 GB |
| Images (object storage, later) | 400k products × 300 KB | ~120 GB |
| Redis menu cache (later) | 12k branches × 50 KB ≈ 600 MB; OTP/rate-limit/idempotency keys a few hundred MB (refresh-token state is in Postgres) | Start with 4 GB |

Multiply database sizes by 3–4 for replicas and backups. **Honest note (§6.4):** one well-indexed Postgres primary with replicas can handle this load; **sharding is a learning exercise, not a need.**

## 5. First-slice SLOs (measurable, `quick-bite-core-service` only)

- `GET /v1/branches/{id}/menu`: p95 < 100 ms, p99 < 250 ms.
- `Catalog.GetBranch` / `Catalog.QuoteCart` (gRPC): p95 < 100 ms.
- Auth + permission/scope middleware: p95 < 50 ms.
- Zero cross-tenant reads or cross-scope writes across the authorization test matrix.
- Availability 99.9%; no confirmed master-data change lost (restore drills deferred with DevOps).
