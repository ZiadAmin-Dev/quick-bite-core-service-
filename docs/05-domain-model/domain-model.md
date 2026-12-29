# Domain Model — `quick-bite-core-service`

Status: drafted · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§2, §4, §8.1, §9.1, §10.2)

## 1. Bounded contexts (all inside `quick-bite-core-service`)

| Module / context | Owns | Public interface / events (future) |
|---|---|---|
| `identity` | Users (customers, admins, staff), customer addresses, password resets, refresh tokens | `AuthGuard` · `TenantApproved` |
| `memberships` | Invites, memberships, restaurant/branch scope access tables, roles, permissions (`resource`, `action`) | `requirePermission(permission, scope)`, `Invites.accept` |
| `tenancy` | Tenants, restaurants (brands), branches, delivery zones, hours | `Catalog.GetBranch` · `BranchStatusChanged` |
| `catalog` | Menus, product categories, products, product branch details | `Catalog.GetBranch`, `Catalog.QuoteCart` · `MenuUpdated`, `ItemAvailabilityChanged` |

**Outside this service:** `ordering` (carts, orders, order lifecycle, saga), `payment` (gateway, API keys, refunds, ledger), `delivery` (drivers, dispatch, locations), `notification`, `insights`. No module here holds a cart or order table.

Boundaries inside `quick-bite-core-service` are strict from day one: no module reads another module's tables; it uses the public service interface or an event (§8.1). Automated architecture tests fail on forbidden imports.

## 2. Ubiquitous language

| Term | Meaning |
|---|---|
| **Tenant** | One restaurant organization; owns brands and branches; belongs to one country |
| **User** | An account: Customer, Platform Admin, or restaurant/branch staff member |
| **Customer** | End user with profile and delivery addresses; has no tenant membership |
| **Admin** | Platform operator who approves/suspends tenants and manages base config |
| **Restaurant (brand)** | A brand inside a tenant |
| **Branch** | A physical location of a restaurant: address, IANA time zone, location, delivery zone, hours, status |
| **Approval gate** | A `PENDING` or `SUSPENDED` tenant allows status read but denies all tenant-scoped permissions (`403 TENANT_PENDING_APPROVAL` / `TENANT_SUSPENDED`) |
| **Invite** | Single-use, expiring token (`token_hash`) issued by an authorized member; the only way to become a restaurant/branch member (no self-signup into a tenant) |
| **Membership** | `user -> membership(tenant, role, scope) -> role -> permissions`; scope stored via explicit `member_restaurant_accesses` / `member_branch_accesses` rows (not an array column) |
| **Restaurant member** | Membership scoped to assigned restaurants |
| **Branch member** | Membership scoped to assigned branches |
| **Scope** | Resource boundary of a membership: whole tenant, assigned restaurants, or assigned branches |
| **Permission** | `(resource, action)` pair forming a string such as `menu:write`, `item:availability`, `member:invite`; **code checks permissions, never role names** |
| **Menu** | A collection of categories/products for a restaurant |
| **Category / Product** | Catalog hierarchy scoped to a restaurant, with Arabic and English names/descriptions |
| **Product branch details** | Per-branch price, availability ("sold out") and optional P3 stock for a product — unique `(branch_id, product_id)` |
| **Price** | Integer minor units + currency (`EGP`, `SAR`, `AED`) |

### Future extension (illustrated, not implemented in P1)

**Customer membership / loyalty tiers (e.g. VIP customers)** are out of scope now, but the model deliberately leaves room for them:

- **Keep `memberships` strictly RBAC** (`tenant, role, scope` for staff). Never overload it with customer tiers — customer identity is separate from tenant memberships.
- **Customer account type is not a closed enum**: a customer profile can later carry a nullable tier/segment reference (`customer_tier_id`) or a separate `customer_tiers` / `customer_segments` table without breaking existing users, auth or RBAC.
- **Benefits belong to other services**: tier rules (discounts, fee waivers, loyalty points — blueprint `CHK-07`, `TEN-04` is tenant billing, not customer tiers) would be evaluated by `promotions` / `ordering`, consuming customer tier facts from `quick-bite-core-service` via gRPC or events. No order or benefit logic enters `quick-bite-core-service`.

## 3. Entities, value objects and invariants

- **Money** — value object `{ amountMinor: bigint, currency }`; never floats (§4.2).
- **Time** — all timestamps UTC; branch stores IANA time zone (`Africa/Cairo`, etc.); never hard-code offsets (Cairo has DST).
- **Languages** — `ar` and `en` text on names/descriptions; Arabic normalization for search later (§4.2).
- **IDs** — UUIDv7 (time ordered, index friendly) (§9.1).
- **IDs from clients** — never accept `tenant_id`, role or permission from the client; effective tenant and scope come from the authenticated membership.

Invariants:
1. A membership always has one tenant, one role and an explicit scope.
2. Every permission check verifies **both** role permission and resource scope (§2), **and** that the effective tenant is `APPROVED`.
3. Nobody can self-register into a tenant: a membership is created only by accepting a single-use, unexpired invite from an authorized inviter.
4. Every tenant-owned row carries `tenant_id` and `country_code`.
5. A product price visible to `ordering` comes from `product_branch_details.price_minor` when a row exists, otherwise the product base price (`base_price_minor`).
6. Availability toggles are conditional updates; concurrent conflicting toggles return `409`.
7. Sensitive actions (approvals, suspensions, invites, revocations, price changes) write `audit_log` in the same transaction.
8. `users.email` and `users.phone` (when present, E.164 normalized) uniquely identify an account; phone OTP/recovery must resolve to exactly one user.

## 4. Permission matrix (§2 subset)

| Permission | Owner | Rest. Mgr | Branch Mgr | Staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Invite and manage staff | ✔ | ✔ | own branch | | ✔ |
| Edit menu and prices | ✔ | ✔ | | | |
| Toggle item availability | ✔ | ✔ | ✔ | ✔ | |
| Suspend a tenant | | | | | ✔ |

Billing/subscription, refunds, order confirmation and sales reports are **not** quick-bite-core-service first-slice permissions.

## 5. Domain events (catalog defined now, relay in Phase 3–4)

Envelope (§10.2): `eventId`, `type`, `version`, `occurredAt`, `aggregateId`, `aggregateVersion`, `tenantId`, `country`, `correlationId`, `causationId`, `data`. Facts in the past tense; add fields, never rename them; no secrets or unnecessary personal data.

Published by `quick-bite-core-service`: `TenantApproved`, `BranchStatusChanged`, `MenuUpdated`, `ItemAvailabilityChanged`.
