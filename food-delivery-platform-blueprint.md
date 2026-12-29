# Food Delivery SaaS Platform: Engineering Blueprint v0.1

**Type:** learning project built to production standards
**Markets:** Egypt, Saudi Arabia, UAE
**Stack:** not decided yet (see section 21)
**Rule zero:** no concept goes in unless you can show the problem it solves, break it on purpose, and measure the fix.

## Contents

1. Vision and scope
2. Actors and access control
3. Functional requirements
4. Business rules
5. Non-functional requirements
6. Capacity estimation
7. Architecture
8. Services in detail
9. Data architecture
10. Events, outbox and sagas
11. Checkout and payment flows
12. API standards
13. Security
14. Resilience and error handling
15. Observability
16. Code architecture
17. Testing
18. DevOps
19. Multi-region design
20. Documentation before code
21. Stack decision
22. Roadmap
23. Learning labs
24. Extra topics to learn
25. Open decisions

---

## 1. Vision and scope

A multi-tenant SaaS platform with two sides:

- **Customers** discover restaurants, order, pay and track delivery.
- **Restaurant businesses** run their whole operation: brands, branches, menus, staff, orders, reports and billing.

A **tenant** is one restaurant organization. It owns one or more restaurants (brands), and each restaurant has branches. Each tenant belongs to one country.

**Out of scope for now:** driver bonuses and incentives, table reservations, dine-in POS, grocery/pharmacy, group ordering, marketplace ads, native mobile apps (build APIs plus a minimal web client).

**Hard sequencing rule — backend first, DevOps later:** do **not** deploy or touch anything related to DevOps until **all six services are built and tested**. That means no Docker/Compose, CI/CD, staging, reverse proxy/load balancer, monitoring/observability infrastructure, backups/restore drills or Kubernetes during the build phases. The focus right now is backend engineering only; DevOps is postponed, not cancelled, and will be taken up after the whole program is finished. Where a section below mentions these topics, treat it as deferred (see §18).

**Priority tags used below:** **P1** first usable release, **P2** completes the platform, **P3** stretch.

---

## 2. Actors and access control

| Actor | Scope | Summary |
|---|---|---|
| Guest | Public | Browses and searches without an account |
| Customer | Own data | Orders, pays, tracks, reviews |
| Restaurant Owner | Whole tenant | Full control, including billing and staff |
| Restaurant Manager | Assigned restaurants | Menus, promotions, branches, reports |
| Branch Manager | Assigned branches | Branch hours, availability, shifts, orders |
| Staff (cashier, kitchen) | One branch | Handles incoming orders and kitchen status |
| Delivery Agent | Own deliveries | Goes online, accepts, delivers, collects COD |
| Support Agent | Platform, limited | Handles complaints and refunds |
| Platform Admin | Platform | Onboarding, configuration, monitoring |

### RBAC model

`user -> membership(tenant, role, scope) -> role -> permissions`

Permissions are strings such as `menu:write`, `order:confirm`, `refund:create`. The code checks permissions, never role names. Every check has two parts: **does the role allow the action** and **is the resource inside the user's scope**.

| Permission | Owner | Rest. Mgr | Branch Mgr | Staff | Support | Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Billing and subscription | ✔ | | | | | ✔ |
| Invite and manage staff | ✔ | ✔ | own branch | | | ✔ |
| Edit menu and prices | ✔ | ✔ | | | | |
| Toggle item availability | ✔ | ✔ | ✔ | ✔ | | |
| Confirm / reject orders | ✔ | ✔ | ✔ | ✔ | | |
| Request refund | ✔ | ✔ | ✔ | | ✔ | ✔ |
| View sales reports | ✔ | ✔ | own branch | | | ✔ |
| Suspend a tenant | | | | | | ✔ |

---

## 3. Functional requirements

### 3.1 Identity and accounts

| ID | Requirement | P |
|---|---|:-:|
| IAM-01 | Register and log in by phone OTP or email and password | 1 |
| IAM-02 | Access token plus rotating refresh token; logout from one or all devices | 1 |
| IAM-03 | Password reset, phone/email verification | 1 |
| IAM-04 | Customer profile and multiple addresses with map pin | 1 |
| IAM-05 | Invite staff by link, assign role and branch, revoke access immediately | 1 |
| IAM-06 | MFA for owners and admins | 2 |
| IAM-07 | Account deletion and data export | 2 |
| IAM-08 | Social login | 3 |

### 3.2 Restaurant onboarding and SaaS

| ID | Requirement | P |
|---|---|:-:|
| TEN-01 | Restaurant applies, uploads documents, admin approves or rejects | 1 |
| TEN-02 | Create restaurants and branches with location, delivery zones (polygon or radius) | 1 |
| TEN-03 | Opening hours, holidays, Ramadan schedule, temporary pause ("busy mode") | 1 |
| TEN-04 | Subscription plans (limits on branches, staff, features) and commission rate | 2 |
| TEN-05 | Monthly invoices, commission statements, settlement ledger | 2 |
| TEN-06 | Feature flags per plan and per tenant | 2 |
| TEN-07 | Public API keys and outgoing webhooks for a restaurant's POS | 3 |

### 3.3 Menu and catalog

| ID | Requirement | P |
|---|---|:-:|
| CAT-01 | Categories, items, images, Arabic and English text | 1 |
| CAT-02 | Variants (size) and modifier groups with min/max selection | 1 |
| CAT-03 | Per-branch price override and availability ("sold out") | 1 |
| CAT-04 | Scheduled menus (breakfast, iftar, suhoor) | 2 |
| CAT-05 | Bulk import from CSV/Excel as a background job with error report | 2 |
| CAT-06 | Price history and menu change audit | 2 |
| CAT-07 | Optional stock quantity per item with safe decrement | 3 |

### 3.4 Discovery and search

| ID | Requirement | P |
|---|---|:-:|
| DIS-01 | List restaurants that deliver to the chosen address | 1 |
| DIS-02 | Filter by cuisine, rating, delivery fee, time, open now, offers | 1 |
| DIS-03 | Full-text search over restaurants and dishes, Arabic and English, typo tolerant | 1 |
| DIS-04 | Autocomplete | 2 |
| DIS-05 | Favorites and recent searches | 2 |
| DIS-06 | "Recommended for you", "popular near you", "often ordered together" | 2 |

### 3.5 Cart and checkout

| ID | Requirement | P |
|---|---|:-:|
| CHK-01 | Cart tied to one branch, survives logout and device change | 1 |
| CHK-02 | Server-side price quote: items, modifiers, delivery fee, service fee, VAT, discount | 1 |
| CHK-03 | Revalidate price, availability, zone and opening hours at placement | 1 |
| CHK-04 | Pay online or cash on delivery | 1 |
| CHK-05 | Coupons with usage limits per user and globally (no over-redemption) | 2 |
| CHK-06 | Scheduled orders | 3 |
| CHK-07 | Wallet balance for refunds and loyalty points (ledger based) | 3 |
| CHK-08 | Tips and order notes | 3 |

### 3.6 Orders

| ID | Requirement | P |
|---|---|:-:|
| ORD-01 | Place order exactly once even if the client retries | 1 |
| ORD-02 | Restaurant receives new orders live, confirms or rejects with a reason | 1 |
| ORD-03 | Unanswered order expires automatically after a configurable timeout | 1 |
| ORD-04 | Customer cancels only before confirmation | 1 |
| ORD-05 | Kitchen marks preparing and ready, sets estimated prep time | 1 |
| ORD-06 | Full status timeline with actor and timestamp | 1 |
| ORD-07 | Order history with cursor pagination; reorder | 1 |
| ORD-08 | Restaurant board: live queue, search, filters | 1 |
| ORD-09 | Exceptional cancellation by restaurant or support after confirmation, with reason and refund | 2 |
| ORD-10 | Receipt/invoice PDF generated in the background | 2 |

### 3.7 Payments

| ID | Requirement | P |
|---|---|:-:|
| PAY-01 | Hosted or embedded gateway checkout; card data never touches our servers | 1 |
| PAY-02 | Verified, deduplicated webhooks | 1 |
| PAY-03 | Full and partial refunds | 1 |
| PAY-04 | COD: record cash collected by driver | 1 |
| PAY-05 | Nightly reconciliation against the gateway, mismatches flagged | 2 |
| PAY-06 | Double-entry ledger: customer payment, commission, restaurant payable, driver cash | 2 |
| PAY-07 | Saved cards through gateway tokens | 3 |

### 3.8 Delivery

| ID | Requirement | P |
|---|---|:-:|
| DLV-01 | Driver onboarding and approval; online/offline | 1 |
| DLV-02 | Offer order to nearby driver; accept, reject, timeout, offer to next | 1 |
| DLV-03 | Live location and status over WebSocket | 1 |
| DLV-04 | Pickup and dropoff confirmation (code/OTP) | 1 |
| DLV-05 | ETA estimate | 2 |
| DLV-06 | Failed delivery flow (customer unreachable) | 2 |
| DLV-07 | Driver cash balance and settlement, COD limit | 2 |
| DLV-08 | Batching two orders in one trip | 3 |
| DLV-09 | Bonuses and incentives | out |

### 3.9 Notifications

| ID | Requirement | P |
|---|---|:-:|
| NTF-01 | Push, SMS, email and in-app, from templates in two languages | 1 |
| NTF-02 | User preferences; transactional messages cannot be disabled | 2 |
| NTF-03 | Retries, provider failover, delivery log, no duplicates | 2 |
| NTF-04 | Marketing campaigns with throttling and quiet hours | 3 |

### 3.10 Reviews, support, analytics, administration

| ID | Requirement | P |
|---|---|:-:|
| REV-01 | Rate restaurant and driver only after delivery, one review per order | 2 |
| REV-02 | Restaurant reply and moderation | 3 |
| SUP-01 | Customer complaint tickets linked to an order | 2 |
| SUP-02 | Support views order timeline and issues refunds within a limit | 2 |
| ANL-01 | Sales, top items, peak hours, acceptance and cancellation rates | 2 |
| ANL-02 | Platform dashboard: order volume, revenue, funnel, delivery time | 2 |
| ADM-01 | Manage tenants, users, plans, cities, cuisines, fees | 1 |
| ADM-02 | Immutable audit log of sensitive actions | 1 |
| ADM-03 | Dead-letter queue viewer with replay | 2 |

---

## 4. Business rules

### 4.1 Order lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: online
    [*] --> PLACED: cash on delivery
    PENDING_PAYMENT --> PLACED: payment confirmed
    PENDING_PAYMENT --> PAYMENT_FAILED: failed or timed out
    PENDING_PAYMENT --> CANCELLED: customer cancels
    PLACED --> CONFIRMED: restaurant accepts
    PLACED --> REJECTED: restaurant rejects
    PLACED --> EXPIRED: no response in time
    PLACED --> CANCELLED: customer cancels
    CONFIRMED --> PREPARING
    PREPARING --> READY
    READY --> PICKED_UP
    PICKED_UP --> DELIVERED
    PICKED_UP --> DELIVERY_FAILED
    CONFIRMED --> CANCELLED: platform or restaurant only
    PREPARING --> CANCELLED: platform or restaurant only
    READY --> CANCELLED: platform or restaurant only
    DELIVERED --> [*]
```

Invariants:

1. The restaurant never sees an online order before payment is confirmed.
2. The customer can cancel only in `PENDING_PAYMENT` or `PLACED`.
3. Every transition is validated by one state machine and written to `order_status_history`.
4. `REJECTED`, `EXPIRED` and `CANCELLED` trigger a refund or void if money was taken.
5. Order items store a **snapshot** of name and price. Later menu edits never change old orders.
6. Delivery status (searching, assigned, arrived, picked up) is a **separate** state machine in the delivery service. Driver assignment may run while the kitchen is preparing.

**The classic race:** the customer presses cancel while staff press confirm. Both use a conditional update, so only one wins:

```sql
UPDATE orders
SET status = 'CANCELLED', version = version + 1, updated_at = now()
WHERE id = :id AND status = 'PLACED';
-- 0 rows affected => someone else moved it first => return 409
```

A payment webhook can also arrive **after** the order was cancelled or expired. In that case record the payment and refund it automatically. Never revive the order.

### 4.2 Money, time and language

- Store money as **integers in minor units** plus currency (`EGP`, `SAR`, `AED`). Never floats.
- VAT, fees and commission are configuration per country, with the applied rate copied onto the order.
- Store timestamps in UTC; store each branch's IANA time zone (`Africa/Cairo`, `Asia/Riyadh`, `Asia/Dubai`). Cairo has daylight saving, so never hard-code offsets.
- Arabic search needs normalization (Ø£/Ø¥/Ø¢ to Ø§, Ø© to Ù‡, Ù‰ to ÙŠ, strip diacritics).

---

## 5. Non-functional requirements

### 5.1 Performance

A response under 1 ms is **not achievable** for a user request: the network alone takes far longer. A Redis lookup inside one data center can take about a millisecond, so keep that as an internal component goal. The targets to test are:

| Operation | Target (server side unless stated) |
|---|---|
| Cache lookup | about 1 ms |
| Menu and restaurant browsing | p95 < 100 ms, p99 < 250 ms |
| Search and autocomplete | p95 < 200 ms |
| Price quote | p95 < 300 ms |
| Checkout, end to end | p95 < 3 s, p99 < 5 s |
| Status change visible to customer | p95 < 2 s |
| Driver location visible to customer | p95 < 3 s |

Latencies are percentiles, never averages.

### 5.2 Consistency

| Data | Model |
|---|---|
| Order state, payment records, coupon usage, ledger | Strong, ACID inside the owning service |
| Across order, payment and delivery | Eventual, through saga + outbox + idempotent consumers, with the invariants in 4.1 |
| Menu cache, search index | Eventual, a few seconds |
| Analytics, recommendations | Eventual, minutes are acceptable |

Separate databases cannot share one ACID transaction. Do not reach for two-phase commit; design the in-between states explicitly (that is why `PENDING_PAYMENT` exists).

### 5.3 Other qualities

| Quality | Target |
|---|---|
| Availability (browse and order path) | 99.9%, about 43 minutes of downtime per 30 days |
| Durability | No confirmed order or payment lost (RPO/RTO and restore drills deferred with DevOps) |
| Scalability | Stateless services; scale horizontally; handle 10x average traffic |
| Security | See section 13 |
| Maintainability | Enforced module boundaries, automated architecture tests, documented decisions |
| Observability | Every request traceable end to end by one ID |
| Localization | Arabic (RTL) and English |

---

## 6. Capacity estimation

These are **assumptions to design and load-test against**, not measurements.

### 6.1 Traffic

| Item | Calculation | Result |
|---|---|---|
| API requests per day | 200k DAU × 40 | 8M |
| Average RPS | 8M / 86,400 | ~93 |
| Lunch peak (30% of the day in 2 h) | 2.4M / 7,200 | ~333 RPS |
| **Design peak** (3x headroom for iftar and campaigns) | | **1,000 RPS** (850 read / 150 write) |
| Stress test | 2x design | 2,000 RPS |
| Orders per day | 25% of DAU | 50,000 (~0.6/s) |
| Orders at lunch peak | 15,000 / 7,200 s | ~2/s, design for 20/s |
| Active drivers, design | 7,500 orders in peak hour / 2 per driver, rounded up | 5,000 |
| Driver location writes | 5,000 drivers, one ping per 5 s | **1,000 writes/s** |
| Concurrent orders | 7,500/h × 40 min | ~5,000 |
| Concurrent WebSocket connections | customers + drivers + restaurant screens | ~13,000, design 25,000 |

Driver pings are a separate telemetry stream, outside the 85/15 ratio. They are far more frequent than orders, so they go to Redis, not straight into Postgres.

In Ramadan the peak moves to iftar and suhoor and is much sharper. Make it a load-test scenario.

Assumed country split: Egypt 60%, Saudi 25%, UAE 15%.

### 6.2 Storage

| Data | Assumption | Size |
|---|---|---|
| Orders, items, history, payments | 50k/day × 5 KB incl. indexes | ~91 GB/year |
| Users and addresses | 3M registered × 2 KB | ~6 GB |
| Catalog | 5k restaurants, 12k branches, 400k items × 2 KB | ~1 GB |
| Images (object storage) | 400k items × 300 KB across sizes | ~120 GB |
| Driver location history | ~1,200 average online drivers, 16 h/day, 100 B per point | ~1.4 GB/day; keep 30 days ≈ 41 GB |
| Analytics events | 200k × 50 events × 500 B | 5 GB/day; keep 90 days ≈ 450 GB |
| Logs | ~25M lines/day × 700 B | ~17 GB/day; keep 14 days ≈ 245 GB |

Multiply database sizes by 3 to 4 for replicas and backups.

### 6.3 Bandwidth

| Traffic | Calculation | Result |
|---|---|---|
| API responses | 8M × 20 KB | 160 GB/day, ~4.8 TB/month |
| API peak | 1,000 RPS × 20 KB | 20 MB/s ≈ 160 Mbps |
| Images via CDN | 200k × 1.5 sessions × 40 images × 30 KB | 360 GB/day, ~10.8 TB/month |
| Image peak | 30% in 2 h | ~15 MB/s ≈ 120 Mbps; origin ~12 Mbps at 90% hit rate |

### 6.4 Memory and sizing notes

- Redis: menus 12k × 50 KB ≈ 600 MB, sessions ≈ 200 MB, idempotency and geo data ≈ a few hundred MB. Start with 4 GB.
- Honest note: one well-indexed Postgres primary with replicas can handle this load. **Sharding is a learning exercise here, not a need.** Write that in the ADR.

---

## 7. Architecture

### 7.1 Decision

**Six independent standalone services.** Each service is its own self-contained project with its own source tree, `package.json`, database and secrets — no shared runtime monorepo, no shared database.

| Service | Owns | Why separate | Storage |
|---|---|---|---|
| `quick-bite-core-service` | Customers, users, admins, restaurant members, branch members (RBAC), restaurants, branches, menus, products, product categories, per-branch prices/availability | Master data for people and restaurant catalog — **no carts, orders, payments or deliveries** | Postgres, Redis |
| `ordering` | Cart, order lifecycle, saga orchestration | Critical path, its own scaling and rules | Postgres, Redis |
| `payment` | Gateway, refunds, ledger, reconciliation | Security isolation, auditability | Postgres |
| `delivery` | Drivers, dispatch, location tracking | Very high write rate, different scaling | Postgres (PostGIS), Redis GEO |
| `notification` | Push/SMS/email, WebSocket gateway | Slow third parties must not block orders; long-lived connections | Postgres, Redis |
| `insights` | Analytics and recommendations | Read-heavy, eventual, may fail safely | MongoDB, Redis |

An **API gateway** (Nginx, Traefik or Kong) sits in front. It is infrastructure, not a seventh service: TLS, routing, rate limiting, request size limits. (Set up in the deferred DevOps phase — §1, §18.)

### 7.2 About "standalone services"

Each service in the table above is **a whole service on its own**, laid out like a standalone backend project: `src/app/<module>/` (controller, service, entity, dto, repository, routes, errors), `src/lib/`, `src/pkg/`, `src/migrations/`, `package.json`, `tsconfig.json`, `.env`. Every row answers "why separate?".

- One service owns one database and its own secrets. For example, the **payment gateway API key lives only in `payment`** — `quick-bite-core-service` and `ordering` never hold it.
- Services communicate over REST/HTTPS, gRPC with deadlines, and domain events through the broker (§7.4). No service reads another service's database or imports another service's repository.
- Shared `.proto` files and event schemas live in a **versioned contracts folder**, referenced by every service that needs them (§12.5).

Build order: start with the standalone **`quick-bite-core-service`** service, then **`ordering`** (cart, COD order, state machine) to complete the first slice, then `payment`, `notification`, `delivery`, `insights` (roadmap, §22).

### 7.3 Container diagram

```mermaid
flowchart LR
    C[Customer and restaurant web] --> GW[API Gateway]
    D[Driver app] --> GW
    GW --> M[quick-bite-core-service]
    GW --> O[ordering]
    GW --> DL[delivery]
    GW <--> N[notification and WebSocket]
    O -- gRPC quote --> M
    O -- gRPC intent --> P[payment]
    P <--> K[Payment gateway]
    O <--> B[(Message broker)]
    P <--> B
    DL <--> B
    M <--> B
    B --> N
    B --> I[insights]
```

### 7.4 Communication rules

| Need | Use |
|---|---|
| Client to system | REST/JSON over HTTPS |
| Server push to client | WebSocket |
| Service needs an answer now | gRPC with a deadline |
| "Something happened" | Domain events through the broker |
| Payment provider to system | Signed HTTPS webhooks (verified and deduplicated) |
| Slow or retryable work | Background job queue |

No service reads another service's database. Avoid synchronous chains longer than two hops.

**Broker choice:** start with **RabbitMQ** (routing, retries, dead-letter queues are easy to see). Later add **Kafka** (or Redpanda) for the analytics stream to learn partitions, consumer groups, offsets and replay.

---

## 8. Services in detail

### 8.1 quick-bite-core-service (standalone service)

**Strict scope:** customers, users, admins, restaurant members, branch members, restaurants, branches, menus, products, product categories and per-branch product prices/availability — plus **login, authentication, roles, permissions and authorization** (system of record for people, access control and master data). **No carts, orders, order status, payments or deliveries live here** — those belong to `ordering`, `payment` and `delivery`. Keeping auth here (rather than in a seventh service) keeps `permission + scope` checks next to the tenant/membership/branch rows they depend on and preserves atomic tenant + owner + branch creation (see ADR 0002).

Modules: `identity` (users, customer addresses, password resets, auth), `memberships` (RBAC: invites, memberships, restaurant/branch scope access tables, roles, permissions), `tenancy` (tenants, restaurants, branches, hours, delivery zones), `catalog` (menus, product categories, products, product branch details).

Module rules: each owns its tables (use a Postgres schema per module); other modules use its public interface or its events, never its tables; an automated architecture test fails on forbidden imports.

**Onboarding and access rules:**
- **Owner:** self-registration creates only a `users` row + a `PENDING` tenant application. Login works so the applicant can see status, but `requirePermission` returns `403 TENANT_PENDING_APPROVAL` on all owner actions until Platform Admin approves (`APPROVED`) and activates the tenant-scoped owner membership. `REJECTED` lets the user reapply; `SUSPENDED` immediately blocks all tenant actions (`403 TENANT_SUSPENDED`), checked on every request.
- **Staff / Managers:** **no self-signup into a tenant.** Membership always starts with a single-use, expiring `invites` token created by an authorized inviter (`member:invite` + scope) specifying role and restaurant/branch scope. An invitee with an existing account logs in and accepts; an invitee without an account registers via the invite link (same email) and accepts in one transaction. Inviters cannot grant a role or scope wider than their own; revocation sets `memberships.status = REVOKED` and invalidates refresh tokens immediately.

- APIs: `/v1/auth/*`, `/v1/users/*`, `/v1/invites/*`, `/v1/restaurants/*`, `/v1/branches/*`, `/v1/branches/{id}/menu`, `/v1/admin/*`
- gRPC: `Catalog.GetBranch`, `Catalog.QuoteCart` (read-only catalog price lookup for `ordering` — `quick-bite-core-service` does not own orders)
- Publishes: `MenuUpdated`, `ItemAvailabilityChanged`, `BranchStatusChanged`, `TenantApproved`

Other blueprint features (promotions, search, reviews, support, billing) are outside this service's current scope.

**Forward compatibility:** customer membership / loyalty tiers (e.g. VIP customers) are not in P1, but customer identity stays separate from tenant RBAC `memberships`, so a future tier/segment attribute or table can be added to `quick-bite-core-service` without breaking auth or access control. Tier benefits (discounts, fee waivers, loyalty points — `CHK-07`) would be evaluated by `promotions` / `ordering` via `quick-bite-core-service`'s public interface or events.

### 8.2 ordering

- APIs: `POST /v1/orders`, `POST /v1/orders/{id}/cancel`, `/confirm`, `/reject`, `/ready`, `GET /v1/orders`
- Publishes: `OrderPlaced`, `OrderConfirmed`, `OrderRejected`, `OrderCancelled`, `OrderExpired`, `OrderReady`
- Consumes: `PaymentSucceeded`, `PaymentFailed`, `DeliveryPickedUp`, `DeliveryCompleted`, `DeliveryFailed`
- Jobs: expire unpaid orders, expire unanswered orders

### 8.3 payment

- gRPC: `CreatePaymentIntent`, `GetPaymentStatus`
- HTTP: `POST /v1/webhooks/{provider}`
- Publishes: `PaymentSucceeded`, `PaymentFailed`, `RefundCompleted`
- Consumes: `OrderRejected`, `OrderCancelled`, `OrderExpired`, `DeliveryCompleted` (COD ledger)

A `PaymentProvider` interface with adapters: `KashierProvider`, `CashProvider`, `FakeProvider` (for tests and failure injection).

**Gateway coverage:** sources disagree on whether Kashier can onboard merchants in Saudi Arabia and the UAE or take SAR and AED. Use it for Egypt, confirm the rest with Kashier directly, and keep other countries behind the same interface. Local card schemes such as mada may add requirements.

Kashier's docs describe `x-kashier-signature` HMAC webhooks and `pay`, `authorize`, `capture`, `void` and `refund` events. Two possible designs:

- **A. Charge then refund:** simpler. A rejected order costs the customer a refund wait.
- **B. Authorize, capture on confirmation, void on rejection:** better experience. Verify your merchant account and each payment method support it.

Build A first; keep the interface ready for B.

### 8.4 delivery

- Latest location in Redis GEO (`GEOADD`, `GEOSEARCH`) with a freshness timestamp per driver.
- Sampled history written in batches to a partitioned table.
- Dispatch: find nearby free drivers, score them, offer to one with a 30 s timeout, move on.
- A driver must not get two active deliveries: enforce with a partial unique index, not only a Redis lock.

```sql
CREATE UNIQUE INDEX one_active_delivery_per_driver
ON deliveries (driver_id)
WHERE status IN ('ASSIGNED', 'AT_BRANCH', 'PICKED_UP');
```

- Publishes: `DriverAssigned`, `DeliveryPickedUp`, `DeliveryCompleted`, `DeliveryFailed`, `DriverLocationSampled`

### 8.5 notification

- Consumes domain events, renders templates, sends through provider adapters.
- WebSocket rooms: `order:{id}`, `branch:{id}:orders`, `driver:{id}`. Authorize every subscription.
- Several instances share messages through Redis Pub/Sub.
- WebSocket delivery is best effort. On reconnect the client **fetches the current state over REST**, then applies newer events by version number.

### 8.6 insights

- MongoDB collections: `events` (TTL index), `daily_branch_stats`, `item_cooccurrence`, `user_preferences`.
- Recommendations in stages: popular nearby, then your history, then "bought together". No machine learning at first.
- If insights is down, the home page falls back to cached popular restaurants.

---

## 9. Data architecture

### 9.1 Principles

- One database per service. Locally they can share one Postgres server with separate databases and users.
- IDs are UUIDv7 (time ordered, index friendly).
- Tenant data carries `tenant_id` and `country_code`.
- Access goes through repositories using **Knex** (or the equivalent, section 21).
- Migrations are versioned and use **expand then contract** so old and new code can run together.

### 9.2 Core tables

| Service | Main tables |
|---|---|
| quick-bite-core-service | users, customer_addresses, password_resets, refresh_tokens, tenants, invites, memberships, member_restaurant_accesses, member_branch_accesses, roles, permissions, role_permissions, restaurants, branches, branch_hours, delivery_zones, menus, product_categories, products, product_branch_details, coupons, coupon_redemptions, reviews, tickets, audit_log |
| ordering | carts, cart_items, orders, order_items, order_status_history, saga_state, idempotency_keys, outbox, inbox |
| payment | payments, payment_attempts, refunds, webhook_events, ledger_accounts, ledger_entries, outbox, inbox |
| delivery | drivers, deliveries, delivery_offers, driver_locations, outbox, inbox |
| notification | templates, preferences, device_tokens, notification_log, inbox |

Password resets (`quick-bite-core-service`, IAM-03): `password_resets` stores `id` (UUIDv7), `user_id`, `otp_hash` (keyed hash, never plaintext), `expires_at`, `created_at` and `consumed_at` — single-use, 5-minute TTL, rate limited per email/IP in Redis (§9.7, §13). Consuming a reset invalidates existing refresh tokens and writes `audit_log`.

Invites (`quick-bite-core-service`, IAM-05): `invites` stores `id` (UUIDv7), `tenant_id`, `email`, `role_id`, scope snapshot (`scope_type`, `scope_ids`), `token_hash`, `expires_at`, `consumed_at`, `invited_by`, `created_at`. Single-use conditional claim converts an accepted invite into `memberships` + explicit scope access rows in one transaction (see §8.1).

```sql
CREATE TABLE orders (
  id              uuid        NOT NULL,
  tenant_id       uuid        NOT NULL,
  branch_id       uuid        NOT NULL,
  customer_id     uuid        NOT NULL,
  country_code    char(2)     NOT NULL,
  status          text        NOT NULL,
  payment_method  text        NOT NULL CHECK (payment_method IN ('ONLINE','COD')),
  currency        char(3)     NOT NULL,
  subtotal_minor  bigint      NOT NULL CHECK (subtotal_minor >= 0),
  delivery_minor  bigint      NOT NULL,
  discount_minor  bigint      NOT NULL DEFAULT 0,
  vat_minor       bigint      NOT NULL,
  total_minor     bigint      NOT NULL CHECK (total_minor >= 0),
  address_snapshot jsonb      NOT NULL,
  version         integer     NOT NULL DEFAULT 1,
  expires_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id)
);
```

### 9.3 Indexes and query optimization

```sql
-- customer history, cursor pagination
CREATE INDEX orders_customer_idx ON orders (customer_id, created_at DESC, id DESC);
-- restaurant live board: partial index stays small
CREATE INDEX orders_live_idx ON orders (branch_id, created_at)
  WHERE status IN ('PLACED','CONFIRMED','PREPARING','READY');
-- expiry worker
CREATE INDEX orders_expiry_idx ON orders (expires_at)
  WHERE status IN ('PENDING_PAYMENT','PLACED');
```

Practice: seed millions of rows, run `EXPLAIN (ANALYZE, BUFFERS)` before and after, enable `pg_stat_statements`, hunt N+1 queries, and learn composite column order, covering indexes, GIN and GiST. Every index costs write speed, so record why each exists.

### 9.4 Transactions, concurrency, deadlocks

| Case | Technique |
|---|---|
| Order status change | Optimistic: `WHERE status = ... AND version = ...` |
| Coupon global limit | Atomic `UPDATE ... SET used = used + 1 WHERE used < max` |
| Limited item stock | Same atomic decrement, or `SELECT ... FOR UPDATE` |
| Workers reading outbox or jobs | `FOR UPDATE SKIP LOCKED` |
| One active delivery per driver | Partial unique index |
| Ledger posting | One transaction, balanced entries, append only |
| Scheduled job on one instance only | Advisory lock or a leader lease |

- Default isolation is **Read Committed**. Use it, and raise it only for a case you can demonstrate. Learn lost update, non-repeatable read, phantom and write skew.
- Lock rows in a **consistent order** (for example by item id). On SQLSTATE `40P01` (deadlock) or `40001` (serialization failure) retry the whole transaction with backoff, a limited number of times.
- Keep transactions short. **Never call an external API inside one.**

### 9.5 Replicas

- Primary for writes; one or two read replicas for browsing, history and reports.
- Replication lag breaks "I just placed an order, where is it?". For a few seconds after a write, read that user's data from the primary.
- Monitor lag; practice a manual failover.

### 9.6 Partitioning, sharding, hot and cold

- **Partitioning (do it):** `orders`, `order_status_history`, `driver_locations` by month (range). In Postgres the primary key of a partitioned table must include the partition key, so it becomes `(id, created_at)`. Decide this early, because it affects foreign keys.
- **Sharding (lab):** first by country (matches multi-region), then try hash by `tenant_id` or with Citus. Study what breaks: cross-shard joins, global uniqueness, rebalancing, hot shards.
- **Hot / cold:** hot = last 3 months; warm = up to 12 months; cold = detached partitions exported to object storage as Parquet. Customer history reads old data through an archive path.
- **Views:** a normal view for the order summary; a materialized view for daily branch sales, refreshed with `REFRESH MATERIALIZED VIEW CONCURRENTLY` (needs a unique index).
- **Row Level Security:** a second wall for tenant isolation. Set the tenant with `SET LOCAL` inside each transaction, and do not connect as the table owner.

### 9.7 Redis

| Key | Use | TTL |
|---|---|---|
| `menu:{branchId}:{lang}` | Cache-aside menu | 10 min ± jitter, invalidated by events |
| `ratelimit:{scope}:{id}` | Rate limiting | window |
| `otp:{phone\|email}` | OTP and attempt count (password reset, phone/email verification) | 5 min |
| `drivers:{city}` (GEO) | Live locations | freshness checked separately |
| `ws:*` channels | Pub/Sub fan-out | none |

Refresh-token state (rotation, reuse detection, logout one/all devices) is durable in Postgres `identity.refresh_tokens`, **not** Redis (ADR 0004); Redis holds OTP/rate-limit counters, cache-aside data and idempotency keys. Learn cache stampede protection (single flight), hot keys, eviction policy and what happens when Redis is down. Never trust cached prices at checkout.

### 9.8 Elasticsearch

- Indexes: `restaurants`, `items`; Arabic and English analyzers, edge n-grams or completion suggester, geo filtering.
- Fed by events, never written by the request path. Rebuild with a new index and an alias swap.
- Fallback: a simple Postgres search if the cluster is down.
- Optional lab: build autocomplete yourself with a **Trie**, then compare with Elasticsearch.

### 9.9 Object storage

S3-compatible (MinIO locally). Upload with **pre-signed URLs**, validate type and size, generate thumbnails in a background worker, serve through a CDN. Verification documents stay private.

---

## 10. Events, outbox and sagas

### 10.1 Outbox

Writing to the database and then publishing to the broker can fail in between. Instead:

1. In **one transaction**: change the order and insert into `outbox`.
2. A relay worker reads unpublished rows (`FOR UPDATE SKIP LOCKED`), publishes, waits for broker acknowledgment, marks them sent.
3. Delivery is **at least once**, so consumers must be idempotent: insert `event_id` into `inbox` in the same transaction as the effect.

### 10.2 Event envelope

```json
{
  "eventId": "uuid",
  "type": "order.placed",
  "version": 1,
  "occurredAt": "2027-01-10T12:00:00Z",
  "aggregateId": "orderId",
  "aggregateVersion": 3,
  "tenantId": "uuid",
  "country": "EG",
  "correlationId": "uuid",
  "causationId": "uuid",
  "data": {}
}
```

Rules: events are facts in the past tense; add fields, never rename them; no secrets and minimal personal data; consumers ignore versions older than what they already applied (order of arrival is not guaranteed).

### 10.3 Failures

Retry with exponential backoff and jitter, a limited number of attempts, then a **dead-letter queue** with an alert and a replay tool.

### 10.4 Saga

Use **orchestration** inside `ordering` for the order flow: one place shows the state, timeouts and compensations.

| Step fails | Compensation |
|---|---|
| Payment fails | Mark `PAYMENT_FAILED`, release coupon |
| Restaurant rejects or times out | Refund or void, release coupon |
| No driver found | Alert operations; cancel and refund after a limit |
| Delivery fails | Support decides refund according to policy |

As a lab, implement one side flow with **choreography** and compare.

### 10.5 Background jobs

Order expiry, outbox relay, image processing, menu import, invoices, payment reconciliation, settlements, archive, search reindex, notification retries. Every job must be idempotent, retryable, observable and safe to run on several instances.

---

## 11. Checkout and payment flow

```mermaid
sequenceDiagram
    participant C as Customer
    participant O as ordering
    participant M as quick-bite-core-service
    participant P as payment
    participant G as Gateway
    participant R as Restaurant screen
    C->>O: POST /v1/orders with Idempotency-Key
    O->>M: QuoteCart (gRPC)
    M-->>O: validated prices and totals
    O->>O: save order PENDING_PAYMENT and outbox
    O->>P: CreatePaymentIntent (gRPC)
    P->>G: create payment session
    G-->>P: checkout URL
    P-->>O: checkout URL
    O-->>C: 201 with checkout URL
    C->>G: pays on the gateway page
    G->>P: signed webhook
    P->>P: verify, deduplicate, save, outbox
    P--)O: PaymentSucceeded
    O->>O: PLACED and outbox
    O--)R: OrderPlaced via notification
    R->>O: confirm
    O--)C: OrderConfirmed via WebSocket
```

Payment rules:

- The browser redirect is **not proof of payment**; only a verified webhook or a status inquiry is.
- A **timeout is not a failure**. The state is unknown: ask the gateway, do not charge again.
- Verify the webhook signature, store the raw event, deduplicate, check amount and currency match, respond quickly, process asynchronously.
- COD: no gateway call; the order goes straight to `PLACED`. On delivery, record the driver's cash liability in the ledger. Add anti-abuse rules (limit for new accounts).

---

## 12. API standards

### 12.1 REST

- Plural nouns, `/v1/` prefix, correct status codes, OpenAPI as the contract.
- Errors use Problem Details (RFC 9457):

```json
{
  "type": "https://api.example.com/errors/order-already-confirmed",
  "title": "Order can no longer be cancelled",
  "status": 409,
  "code": "ORDER_ALREADY_CONFIRMED",
  "correlationId": "..."
}
```

### 12.2 Pagination

Cursor (keyset) for feeds, orders and logs. The cursor is an opaque encoding of `(created_at, id)`:

```sql
SELECT * FROM orders
WHERE customer_id = :c AND (created_at, id) < (:createdAt, :id)
ORDER BY created_at DESC, id DESC
LIMIT 21;  -- 20 + 1 to know if there is a next page
```

Use offset only for small admin tables, and measure how it degrades at page 10,000.

### 12.3 Idempotency

Required on order placement, payment and refund.

1. Client sends `Idempotency-Key` (a UUID per intent).
2. Server inserts `(user_id, endpoint, key, request_hash, status)` with a unique constraint.
3. Same key, finished: return the stored response. Still running: `409`. Same key, different body: `422`.
4. Store it in Postgres, in the same transaction as the effect where possible; expire after 24 to 48 h.

### 12.4 Validation

DTOs at every boundary (**Zod** or class-validator). Reject unknown fields. Never accept price, total, role or tenant id from the client.

### 12.5 gRPC

`.proto` files in a shared contracts folder, deadlines on every call, mapped status codes, backward-compatible field numbers, correlation ID in metadata.

---

## 13. Security

- Passwords with Argon2id. OTP rate limited per phone and IP (SMS abuse costs money).
- Short access tokens (about 15 min), rotating refresh tokens with reuse detection. **Option C (ADR 0004):** both tokens travel in `__Host-` `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies via `Set-Cookie` — never in JSON bodies — with CSRF protection (`Origin`/`Referer` check or CSRF token) on all state-changing routes. Refresh token state is durable in `identity.refresh_tokens` (Postgres); **no `access_tokens` table** (access tokens remain stateless JWTs). `users.phone` is unique (nullable, E.164 normalized) so phone OTP/recovery maps to one account. Non-browser clients may also use `Authorization: Bearer`.
- **Broken object level authorization** is the biggest risk here: test that tenant A can never read tenant B's users, members, restaurants, branches or products, with automated tests for every endpoint.
- Payment: hosted checkout to keep card data out of scope, signed webhooks, separate secrets, audit every refund, limits for support agents. Hosted checkout reduces PCI DSS scope; it does not remove all obligations.
- Secrets in a vault or environment injection, never in git. TLS everywhere; mTLS between services as a lab.
- Parameterized queries, output encoding, CORS, security headers, upload validation, SSRF protection for restaurant webhooks.
- Mask phone, address and tokens in logs. Collect only what you need, support deletion.
- Review against the OWASP API Security Top 10. (CI dependency/secret scanning and static analysis are deferred with DevOps.)

---

## 14. Resilience and error handling

| Pattern | Where |
|---|---|
| Timeout | Every outbound call, database query and lock |
| Retry with backoff and jitter | Only idempotent operations; one layer retries, not all |
| Circuit breaker | Payment gateway, SMS/email providers, Elasticsearch, insights |
| Bulkhead | Separate pools and queues per dependency |
| Rate limiting | Gateway and per user, token bucket in Redis |
| Load shedding | Drop recommendations before checkout |
| Fallback | Cached popular list, Postgres search, COD when online payment is down |
| Backpressure | Consumer prefetch limits, queue depth alerts |
| Graceful shutdown | Stop accepting, finish in-flight work, ack messages |
| Health checks | Liveness (process) and readiness (can serve) are different |

**Error handling:** a hierarchy `AppError -> ValidationError, NotFoundError, ConflictError, ForbiddenError, DependencyError`, each with a stable code and a retryable flag. One global handler maps them to HTTP or gRPC. Log once, at the boundary. Never leak stack traces to clients.

---

## 15. Observability

**Deferred with DevOps:** shipping logs to Loki/ELK, OpenTelemetry traces to Jaeger/Tempo, Prometheus/Grafana dashboards and alerts are **not** set up until all six services are built and tested (§1, §18). For now, implement only the backend-side foundations: structured JSON logs to stdout and correlation ID propagation in code.

- **Logs:** structured JSON with `timestamp, level, service, correlationId, traceId, userId, tenantId, event, durationMs`. Do not build your own log service or database: write to stdout.
- **Correlation ID:** created on the request, propagated in HTTP headers, gRPC metadata, message envelopes, job payloads and WebSocket messages.
- **Traces (later):** OpenTelemetry to Jaeger or Tempo.
- **Metrics (later):** Prometheus and Grafana: rate, errors, duration; pool usage, replica lag, queue depth, outbox age, cache hit ratio.
- **Business metrics (later):** orders per minute, payment success rate, time to confirm, stuck orders.
- **Alerts (later):** on user impact (SLO burn), DLQ not empty, outbox lag, payment mismatch. Each alert has a runbook.
- **Audit log** is separate from application logs: who did what, to which record, when.

---

## 16. Code architecture

### 16.1 Layers and import rules

`controller -> service (use case) -> entity/domain <- repository (implementation)`

This is **layered / clean architecture** (related to, but not the same as, MVC or "3-tier"). Inside each standalone service:

```mermaid
flowchart TD
    APP["src/app/<br/>Business modules"] --> LIB["src/lib/<br/>Application glue"]
    LIB --> PKG["src/pkg/<br/>Framework-agnostic providers"]
```

1. **`src/pkg/`** — MUST NOT import from `src/lib` or `src/app`; MUST NOT read `process.env`; no framework or Knex concepts.
2. **`src/lib/`** — may import `src/pkg/` + config; MUST NOT import domain entities/DTOs/controllers from `src/app/` (sole exception: the DI container wiring injectables at startup).
3. **`src/app/`** — may import `src/lib/` and `src/pkg/`; a module MUST NOT import another module's repository directly — cross-module reads go through services or domain events.

Use full layering for `ordering` and `payment`. Simple CRUD modules can be thinner.

### 16.2 Folder structure

Each service is a **standalone project** with its own `package.json`, `tsconfig.json`, `.env` and database:

```text
quick-bite/
  quick-bite-core-service/                       ← whole standalone service
    src/
      app/<module>/                  ← identity, tenancy, catalog, pricing, ...
        controller/                  thin HTTP handlers: validate → service → respond
        service/                     business logic + transactions
        entity/                      domain classes + enums (no framework imports)
        dto/                         *.request.dto.ts, *.response.dto.ts, *.query.dto.ts
        repository/                  Knex queries, column projections, row→entity mappers
        *.routes.ts                  router + guard chain
        *.errors.ts                  module AppError constants
      lib/                           guards, rbac, knex, config, correlation, error,
                                     events/outbox, http/pagination, idempotency, logger, di
      pkg/                           pure providers behind interfaces (cache, messaging, email, utils)
      migrations/                    versioned Knex migrations
      app.ts  routes.ts  server.ts  worker.ts
    docs/                            service docs (PRD, ADRs, diagrams, API contracts)
    test/
    package.json  tsconfig.json  .env.example
  payment/                           ← whole standalone service, owns gateway API key
    src/app/...  src/lib/  src/pkg/  src/migrations/  docs/  package.json
  ordering/  delivery/  notification/  insights/      ← same standalone shape
  contracts/                         versioned .proto files + event schemas (shared)
  infra/                             docker, gateway, monitoring, load tests (DevOps phase only)
```

### 16.3 Design patterns, only where they earn their place

| Pattern | Use |
|---|---|
| Strategy / Adapter | Payment providers, fee and VAT rules per country |
| State | Order lifecycle |
| Factory | Notification channel |
| Repository, Unit of Work | Data access and transactions |
| Decorator | Caching, logging, circuit breaker around a port |
| Chain of Responsibility | Checkout validations |
| Observer / domain events | Module decoupling |
| Specification | Coupon eligibility |

### 16.4 Code quality

Strict typing, linter and formatter, pre-commit hooks, small pull requests, conventional commits, a code review checklist, and automated architecture tests.

---

## 17. Testing

| Type | What |
|---|---|
| Unit | Domain rules, state machine, price calculation |
| Integration | Repositories and messaging against real containers (Testcontainers) |
| Contract | gRPC, events, REST between services (Pact or schema checks) |
| End to end | A few critical paths: order online, order COD, reject and refund |
| Concurrency | 100 parallel cancel/confirm, coupon redemption, same idempotency key |
| Load | k6: average, lunch peak, iftar spike, soak |
| Chaos | Kill a consumer, add latency with Toxiproxy, stop Redis, lag a replica |
| Security | Tenant isolation, authorization matrix |

---

## 18. DevOps — deferred

**Not now.** Per the hard sequencing rule in §1, **no deployment and no DevOps work** happens until **all six services are built and tested**. This is sequencing, not cancellation: DevOps will be done after the backend program is complete.

Deferred checklist (for that later phase — none of it is part of the current build roadmap):

- Docker and Docker Compose (Postgres, Redis, RabbitMQ, MinIO; add others when needed).
- CI with GitHub Actions: lint, test, build image, scan. CD to a staging server.
- Reverse proxy and load balancer in front of two or more instances; prove that sessions and WebSockets still work.
- Environments: local, staging. Config from environment variables, validated at startup.
- Backups with point-in-time recovery, and a **restore drill**.
- Later: Kubernetes (deployments, probes, autoscaling), rolling or blue-green releases, infrastructure as code.

---

## 19. Multi-region design (Egypt, Saudi, UAE)

**Idea: one independent "cell" per country.** An order, its restaurant, driver and payment all live in one country, so there is no cross-region transaction.

- Each cell has its own databases, cache, broker and services.
- Routing by country (subdomain or gateway rule).
- A very small global layer: country directory and platform configuration. Avoid personal data there.
- Cross-country reporting uses aggregated, anonymized data.
- Build with `country_code` everywhere now; running two cells later is a DevOps-phase lab.

**Legal note (not legal advice; verify before any real launch):**

- Saudi PDPL allows transfers abroad only under conditions. A draft consulted on in late 2026 would require keeping data inside the Kingdom.
- Egypt's PDPL generally requires a licence or permit for cross-border transfers, with executive regulations issued in November 2025.
- The UAE federal PDPL's executive regulations were still reported as unpublished in 2026, and payment providers there face stricter localization rules.

Per-country cells are a sensible design for all three.

---

## 20. Documentation before code

| Order | Document | Done when |
|---|---|---|
| 1 | PRD: problem, actors, scope, priorities | P1 list is frozen |
| 2 | Use cases for the critical flows, including failures | Order, cancel, refund, dispatch covered |
| 3 | NFRs and capacity (sections 5, 6) | Every number has an assumption |
| 4 | C4 diagrams: context, container, component | Matches section 7 |
| 5 | Domain model and bounded contexts | Shared vocabulary agreed |
| 6 | ERD per service | Indexes justified |
| 7 | State machines | Every transition has actor and guard |
| 8 | OpenAPI, proto, event catalog (AsyncAPI) | P1 endpoints and events defined |
| 9 | ADRs | One per significant decision |
| 10 | Test plan and SLOs | Measurable |
| 11 | Runbooks | Written in the deferred DevOps phase |

**First ADRs:** stack; standalone services (one project per service); service layering (`src/app` → `src/lib` → `src/pkg`); broker; database per service; saga style; cursor pagination; authentication; tenancy isolation; per-country cells; why sharding is a lab.

ADR template: Context, Options, Decision, Consequences, Revisit when.

Do not document everything before writing a line. Finish 1 to 7 for the **first slice** only, then iterate.

**SDLC:** short iterations (1 to 2 weeks), a board, each story with acceptance criteria. Definition of done: code, tests, logs, docs. (Deployment/Compose checks belong to the deferred DevOps phase.)

---

## 21. Stack decision

The design is stack neutral, but **Knex is Node.js only**.

| Option | Data access | Good if |
|---|---|---|
| Node.js + TypeScript + NestJS | Knex | You want the learning effort on architecture, not on a new language |
| .NET (ASP.NET Core) | Dapper with SqlKata | You target the .NET job market |
| Spring Boot | jOOQ | You target Java enterprise roles |

**Recommendation:** NestJS with TypeScript and Knex, since you already know Node.js. Rebuild one service in another stack later if you want the comparison.

---

## 22. Roadmap

Each phase ends with a working demo, not only code.

| Phase | Build | Learn | Done when |
|---|---|---|---|
| 0. Design | Documents 1 to 7 for the first slice | Requirements, DDD basics, C4, ADRs | You can explain the order flow and its failures |
| 1. Foundation | Standalone `quick-bite-core-service` skeleton (`src/app`, `src/lib`, `src/pkg`, migrations), logger, errors, correlation ID, auth, RBAC | Clean architecture, JWT | Tenant isolation tests pass |
| 2. Core services | `quick-bite-core-service` (restaurants, menu, pricing) + standalone `ordering` (cart, COD order, state machine) | Transactions, indexes, cursor pagination, service-to-service calls | A COD order goes end to end |
| 3. Payments and reliability | Standalone `payment` service (own API key), Kashier sandbox, webhooks, idempotency, outbox, jobs | Idempotency, outbox, circuit breaker | Duplicate and late webhooks cause no damage |
| 4. Real time | Standalone `notification` service, WebSocket, RabbitMQ | Events, retries, DLQ, Pub/Sub | Events, retries and deduplication work correctly |
| 5. Saga and contracts | `ordering` + `payment` orchestration via gRPC and events | Saga, contracts, failure isolation | Killing payment does not corrupt orders |
| 6. Delivery | Dispatch, location tracking | Redis GEO, concurrency, partitioning | 1,000 location writes/s sustained |
| 7. Search and performance | Elasticsearch, caching, replicas, load tests | Caching, query tuning | Targets in 5.1 met and measured |
| 8. Insights | MongoDB, analytics, recommendations, Kafka | CQRS read models, streams | Dashboard rebuilds by replaying events |
| 9. Operate *(deferred DevOps phase)* | Tracing, dashboards, chaos, restore, Kubernetes | SRE basics | You recover from an injected outage using a runbook |
| 10. Scale labs | Cells, sharding, cold storage | Distributed data | Written results of each experiment |

**Deployment and all DevOps work (including Phase 9) start only after Phases 0–8 are built and tested** (§1, §18).

**First slice (do this first):** owner creates a branch and one menu item, customer places a COD order, staff confirm it, the customer sees the status. Nothing else.

---

## 23. Learning labs: break it, then fix it

For each: reproduce the failure, write a test, fix it, record the numbers.

1. **Double order:** send the same request 50 times without, then with, an idempotency key.
2. **Cancel vs confirm race:** remove the status condition and watch it break.
3. **Coupon over-redemption:** 1,000 parallel requests for 100 coupons.
4. **Deadlock:** update two rows in opposite order; read the Postgres log.
5. **Lost event:** crash between commit and publish; then add the outbox.
6. **Duplicate event:** redeliver a message; then add the inbox.
7. **Circuit breaker:** make the fake gateway take 30 s; watch threads and connections pile up; add timeout and breaker.
8. **Cache stampede:** expire a hot menu under load.
9. **Replication lag:** delay the replica and read your own order.
10. **Slow query:** 10M orders, compare plans, offset against cursor.
11. **Partitioning:** measure pruning and dropping a month against deleting rows.
12. **Connection exhaustion *(deferred DevOps phase)*:** scale instances until Postgres refuses; add PgBouncer.

---

## 24. Extra topics to learn

API gateway, OpenTelemetry, database migrations without downtime, connection pooling, event schema versioning, inbox pattern, saga, CQRS (only for insights), CAP and PACELC, distributed locks and fencing tokens, rate limiting algorithms, feature flags, webhooks you send (signing, retries), SLIs/SLOs and error budgets, load testing method, incident reviews, cost awareness.

Know but skip for now: event sourcing, service mesh, GraphQL, multi-primary replication.

---

## 25. Open decisions

1. Stack (section 21).
2. Who delivers: platform drivers, restaurant drivers, or both? (Assumed: platform drivers.)
3. Restaurant response timeout. (Suggested: 5 minutes.)
4. Can one cart span two restaurants? (Assumed: no.)
5. Commission, delivery fee and refund policy per country.
6. Is customer identity shared across countries? (Assumed for v1: separate per country.)
7. Charge then refund, or authorize then capture (section 8.3).
