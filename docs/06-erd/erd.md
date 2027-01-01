# ERD — `quick-bite-core-service`

Status: **split into 3 independent documents** · Source of truth: [`../food-delivery-platform-blueprint.md`](../food-delivery-platform-blueprint.md) (§8.1, §9). The previous system's schema was a **reference for useful field sets**, not a contract; blueprint rules govern IDs, money, tenancy, time zones and auditability.

`quick-bite-core-service` owns **one PostgreSQL database** with 4 schemas (`identity`, `memberships`, `tenancy`, `catalog`, 21 tables). No other service reads it; no cart, order or payment tables exist here (§9.1, §8.1).

## The 3 ERD documents

| # | File | Schema(s) | Tables |
|---|---|---|---|
| 1.1 | [`identity-erd.md`](identity-erd.md) | `identity` | `users`, `customer_addresses`, `password_resets`, `refresh_tokens`, `audit_log` |
| 1.2 | [`memberships-erd.md`](memberships-erd.md) | `memberships` | `roles`, `permissions`, `role_permissions`, `memberships`, `member_restaurant_accesses`, `member_branch_accesses`, `invites` — **includes User vs Tenant vs Membership explanation** |
| 1.3 | [`tenancy-catalog-erd.md`](tenancy-catalog-erd.md) | `tenancy` + `catalog` | `tenants`, `restaurants`, `branches`, `branch_hours`, `delivery_zones`, `menus`, `product_categories`, `products`, `product_branch_details` |

Each file has its own drawn Mermaid diagram and a **table-by-table, column-by-column explanation** (types, allowed enum values, defaults, keys, and purpose).

Physical DDL-level types, indexes and confirmed schema decisions: [`database-schema.md`](database-schema.md).

## Shared conventions across all 3 diagrams

- **Identifiers:** `id uuid` — **UUIDv7 generated in the app** (`src/lib/utils/id.ts`), no DB default; **never BIGINT serial** (blueprint §9.1).
- **Money:** `bigint` integer minor units + `currency char(3)` (`EGP`/`SAR`/`AED`); no floats or decimals (§4.2).
- **Time:** UTC `timestamptz`; branch stores IANA `time_zone` (`Africa/Cairo`, `Asia/Riyadh`, `Asia/Dubai`); never hard-code offsets (Cairo has DST).
- **Tenancy:** tenant-owned rows carry `tenant_id` + `country_code` (`EG`, `SA`, `AE`). RLS `SET LOCAL` is a second wall added in a hardening step. No partitioning in `core-service`.
- **Timestamps:** mutable entities have `created_at` + `updated_at`; immutable junction / append-only tables (`role_permissions`, `member_restaurant_accesses`, `member_branch_accesses`, `password_resets`, `refresh_tokens`, `invites`, `audit_log`) have `created_at` only.
- **Foreign keys:** every drawn relationship is a real PostgreSQL FK, except the two documented exceptions:
  - `invites.scope_ids uuid[]` — pre-acceptance snapshot (converted into FK-backed access rows on acceptance).
  - `audit_log.tenant_id` — append-only audit must survive tenant deletion.
  - `audit_log.actor_id` **is** a nullable FK → `identity.users ON DELETE SET NULL` (integrity + audit survives user deletion).
- **Migration order (FK-safe):** `create_schemas` → `identity` → `tenancy` → `memberships` → `catalog`.
- **Future extension (not P1):** customer/VIP loyalty tiers must not overload RBAC `memberships`; `users` stays free of a closed account-type enum so `customer_tiers` or a nullable `tier_id` can be added later (benefits evaluated by `promotions` / `ordering`).
