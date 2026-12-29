# PRD — `quick-bite-core-service` (first slice)

Status: **frozen P1 list** · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§1–4, §8.1, §22)

## 1. Problem and goal

`quick-bite-core-service` is the **system of record for people and restaurant master data** in the food delivery platform: customer and staff accounts, access control, organizations, restaurants, branches, menus, products, categories and per-branch product prices/availability.

**It does not handle carts, orders, order status, payments, or deliveries.** Those are owned by the standalone `ordering`, `payment` and `delivery` services. `quick-bite-core-service` serves public clients and exposes read-only catalog gRPC APIs to `ordering`.

Rule zero (§1): no concept goes in unless we can show the problem it solves, **break it on purpose**, and measure the fix.

## 2. Decisions carried in

| Decision | Value |
|---|---|
| Stack | Node.js + TypeScript + NestJS + Knex (§21) |
| Service shape | **Standalone service** in `quick-bite-core-service/` (`src/app`, `src/lib`, `src/pkg`, `src/migrations`, own `package.json`, own DB) — ADR 0002 |
| First market | Egypt (`EG`, `EGP`, `Africa/Cairo`), single country cell |
| Auth | Stateless JWT access token + rotating refresh token; no server-side sessions (ADR 0004) |
| DevOps / deployment | **Deferred** until all six services are built and tested (blueprint §1, §18) |

## 3. Actors (this service)

| Actor | Scope | In this service |
|---|---|---|
| Customer | Own account and addresses | Register/login, profile, addresses, browse branch menus |
| Restaurant Owner | Whole tenant | Manage restaurant/branch, menu, products, invite staff |
| Restaurant Manager | Assigned restaurants | Manage menus, products, branch settings |
| Branch Manager | Assigned branches | Manage branch hours, item availability |
| Staff (cashier/kitchen) | One branch | Toggle item availability ("sold out") |
| Platform Admin | Platform | Approve/reject tenant applications, suspend tenants, manage base config |

`ordering` (service client) consumes read-only gRPC catalog/branch lookups.

### Onboarding and access rules (authoritative)

- **Owner first time:** self-registration creates only a `users` row + a `PENDING` tenant application. Login is allowed so the applicant can read application status, but `requirePermission` returns `403 TENANT_PENDING_APPROVAL` on every owner action until Platform Admin approves and activates the tenant-scoped owner membership. `REJECTED` allows reapplying; `SUSPENDED` immediately blocks all tenant actions (`403 TENANT_SUSPENDED`), checked on every request.
- **Staff / Restaurant Manager / Branch Manager:** **no self-signup into a tenant.** Membership always starts with a single-use, expiring `invites` token created by an authorized inviter (`member:invite` + scope) with a role and restaurant/branch scope. Invitee with an existing account logs in and accepts; invitee without an account registers via the invite link (same email) and accepts in one transaction. Inviters cannot grant roles or scopes wider than their own. Revocation sets `memberships.status = REVOKED` + `revoked_at` and invalidates refresh tokens immediately (IAM-05).
- **Platform Admin** is provisioned by the platform, never via a public invite.
- Full sign-up/login case matrix: `02-use-cases/use-cases.md`.

## 4. Scope — frozen P1 list (quick-bite-core-service only)

| ID | Requirement | Note |
|---|---|---|
| IAM-01 | Register and log in by **email + password** | Phone OTP deferred; `phone` unique (E.164) |
| IAM-02 | Access token + rotating refresh token; logout one or all devices | Option C: both in `__Host-` HttpOnly `SameSite=Lax` cookies + CSRF guard (ADR 0004); refresh state in Postgres |
| IAM-03 | Password reset (email OTP) and email verification | Single-use hashed OTP, 5-min TTL, rate limited |
| IAM-04 | Customer profile and multiple addresses | `customer_addresses` with lat/lng; map-pin UI deferred |
| IAM-05 | Invite staff by link, assign role and branch, revoke access immediately | Restaurant members + branch members |
| TEN-01 | Restaurant applies, uploads documents, admin approves or rejects | Minimal approval status |
| TEN-02 | Create restaurants and branches with location and delivery zone (radius) | Polygon deferred |
| TEN-03 | Opening hours, temporary pause ("busy mode") | Minimal `is_open` / status |
| CAT-01 | Menus, categories, products with Arabic and English text | Image URL optional |
| CAT-03 | Per-branch price and availability ("sold out") | `product_branch_details`, integer minor units; `stock` nullable P3 placeholder |
| ADM-01 | Manage tenants, users, cities, cuisines | Minimal |
| ADM-02 | Immutable audit log of sensitive actions | Staff invite/revoke, status and catalog changes |

### Explicitly out of this service
**Carts, orders, order lifecycle, order status history, checkout, quotes owned by ordering** (quick-bite-core-service exposes read-only `Catalog.GetBranch` / `Catalog.QuoteCart` data), payments and gateway API keys (`payment`), drivers and delivery (`delivery`), notifications/WebSocket (`notification`), analytics (`insights`), variants/modifiers, scheduled menus, bulk import, coupons, reviews, support tickets, billing, search/Elasticsearch; and **all DevOps/deployment work** (Docker/Compose, CI/CD, staging, monitoring, Kubernetes) until all services are built and tested.

### Future extension (not in P1, design stays open)

**Customer membership / VIP tiers** are not built now, but the design must be able to accept them later: customers are separate from tenant RBAC memberships, and the customer profile/catalog model leaves room for a future tier or segment attribute (benefits evaluated by `promotions` / `ordering`, not here). See `05-domain-model/domain-model.md`.

## 5. Non-negotiable rules

1. Money is **integer minor units** + currency (`EGP`, `SAR`, `AED`); never floats (§4.2).
2. Never accept `tenant_id`, role or permission from the client (§12.4).
3. Permission checks are `permission + resource scope`, never role names (§2).
4. Tenant A can never read tenant B's users, members, restaurants, branches or products — enforced in every query and covered by automated tests (§13).
5. All timestamps UTC; each branch stores its IANA time zone (`Africa/Cairo`, etc.) (§4.2).
6. Every sensitive action writes to `audit_log` inside the same transaction.
7. All outbound calls, DB queries and locks have timeouts; never call an external API inside a DB transaction (§9.4, §14).

## 6. Done when (exit criteria)

- Automated tenant isolation and RBAC scope tests pass for every endpoint (§13, §22 Phase 1).
- Admin approves a tenant → owner creates a restaurant, branch and product with per-branch price → staff is invited with branch scope → customer browses the branch menu (ar/en).
- `ordering` can call `Catalog.GetBranch` / `Catalog.QuoteCart` over gRPC and receive validated catalog data, with no order data stored in `quick-bite-core-service`.
