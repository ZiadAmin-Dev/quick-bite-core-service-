# Database Schema — `quick-bite-core-service` (physical design)

Status: **ready for migration implementation** · Derived from [`erd.md`](erd.md) and the blueprint (§4.2, §8.1, §9). Previous system schema was a **reference**, not the source of truth.

## 1. Conventions (apply to every table)

| Rule | Value |
|---|---|
| Engine | PostgreSQL (one database for `quick-bite-core-service`), **4 schemas**: `identity`, `memberships`, `tenancy`, `catalog` |
| Primary keys | `id uuid` — **UUIDv7 generated in the app** (`src/lib/utils/id.ts`), no DB default; never BIGINT serial |
| Foreign keys | `uuid` referencing parent `id`, explicit `ON DELETE` rules; all drawn relationships are real FKs except `invites.scope_ids` (pre-acceptance snapshot) and `audit_log.tenant_id` (append-only must survive tenant deletion). `audit_log.actor_id` is nullable FK → `identity.users ON DELETE SET NULL` |
| Timestamps | Mutable entities: `created_at` + `updated_at`; immutable junction/append-only tables (`role_permissions`, `member_restaurant_accesses`, `member_branch_accesses`, `password_resets`, `refresh_tokens`, `invites`, `audit_log`): `created_at` only |
| Money | `bigint` minor units + `currency char(3)` — **never decimal/float** (§4.2) |
| Timestamps | `timestamptz` UTC, `created_at`/`updated_at` default `now()` |
| Geo | `lat`/`lng numeric(10,7)` always; `location geography(Point,4326)` and `polygon geography(Polygon,4326)` **only when PostGIS is installed** |
| Tenant isolation | Tenant-owned rows carry `tenant_id uuid` + `country_code char(2)`; RLS `SET LOCAL` added as second wall (§9.6) |
| Partitioning | **None** in `quick-bite-core-service` first slice (monthly partitioning applies to `orders`/`driver_locations` in other services) |

## 2. Drawn tables & relationships

The 3 drawn ER diagrams (tables with columns + connecting lines) are in [`erd.md`](erd.md) §1:
- 1.1 Identity & auth — `users`, `customer_addresses`, `password_resets`, `refresh_tokens`, `audit_log`
- 1.2 Access control — `invites`, `memberships`, scope access tables, `roles`, `permissions`, `role_permissions`
- 1.3 Tenancy & catalog — `tenants`, `restaurants`, `branches`, `branch_hours`, `delivery_zones`, `menus`, `product_categories`, `products`, `product_branch_details`

## 3. Tables by schema (21 tables)

### `identity`

| Table | Columns |
|---|---|
| `users` | `id uuid PK`, `name varchar(200) NOT NULL`, `email varchar(255) NOT NULL UNIQUE`, `phone varchar(32) UNIQUE` *(nullable, E.164 normalized; UNIQUE allows multiple NULLs)*, `password_hash varchar(255) NOT NULL` (Argon2id), `status varchar(32) NOT NULL DEFAULT 'ACTIVE'`, `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()` |
| `customer_addresses` | `id uuid PK`, `user_id uuid NOT NULL FK → identity.users ON DELETE CASCADE`, `label varchar(100) NOT NULL`, `type varchar(32) NOT NULL DEFAULT 'HOME'` (`HOME`/`WORK`/`OTHER`), `country_code char(2) NOT NULL`, `city varchar(120) NOT NULL`, `street varchar(255) NOT NULL`, `building varchar(100)`, `apartment_number varchar(50)`, `lat numeric(10,7)`, `lng numeric(10,7)`, `is_default boolean NOT NULL DEFAULT false`, `created_at`, `updated_at` |
| `password_resets` | `id uuid PK`, `user_id uuid NOT NULL FK → identity.users ON DELETE CASCADE`, `otp_hash varchar(255) NOT NULL` (keyed HMAC, never plaintext), `expires_at timestamptz NOT NULL` (+5 min), `created_at`, `consumed_at timestamptz` (single-use) |
| `refresh_tokens` | `id uuid PK`, `user_id uuid NOT NULL FK → identity.users ON DELETE CASCADE`, `token_family_id uuid NOT NULL`, `token_hash varchar(255) NOT NULL UNIQUE`, `expires_at timestamptz NOT NULL`, `revoked_at timestamptz`, `created_at` |
| `audit_log` *(append-only)* | `id uuid PK`, `actor_type varchar(16) NOT NULL` (`USER`/`SYSTEM`/`GUEST`), `actor_id uuid FK → identity.users ON DELETE SET NULL` *(nullable for `SYSTEM`/`GUEST`; `SET NULL` is a fallback for hard erasure)*, `tenant_id uuid` *(intentional no-FK: append-only must survive tenant deletion)*, `action varchar(120) NOT NULL`, `target_type varchar(100) NOT NULL`, `target_id varchar(64)`, `before jsonb`, `after jsonb`, `occurred_at timestamptz NOT NULL DEFAULT now()` |

### `memberships`

| Table | Columns |
|---|---|
| `roles` | `id uuid PK`, `name varchar(64) NOT NULL UNIQUE`, `scope_level varchar(32) NOT NULL` (`TENANT`/`RESTAURANT`/`BRANCH`), `created_at timestamptz NOT NULL DEFAULT now()` |
| `permissions` | `id uuid PK`, `resource varchar(80) NOT NULL`, `action varchar(80) NOT NULL`, `created_at` — **UNIQUE `(resource, action)`** (`resource:action`, e.g. `menu:write`) |
| `role_permissions` | `role_id uuid NOT NULL FK → memberships.roles ON DELETE CASCADE`, `permission_id uuid NOT NULL FK → memberships.permissions ON DELETE CASCADE`, `created_at` — **PK `(role_id, permission_id)`** |
| `memberships` | `id uuid PK`, `user_id uuid NOT NULL FK → identity.users ON DELETE CASCADE`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `role_id uuid NOT NULL FK → memberships.roles`, `status varchar(32) NOT NULL DEFAULT 'ACTIVE'` (`ACTIVE`/`REVOKED`), `revoked_at timestamptz`, `created_at`, `updated_at` |
| `member_restaurant_accesses` | `membership_id uuid NOT NULL FK → memberships.memberships ON DELETE CASCADE`, `restaurant_id uuid NOT NULL FK → tenancy.restaurants`, `created_at` — **PK `(membership_id, restaurant_id)`** |
| `member_branch_accesses` | `membership_id uuid NOT NULL FK → memberships.memberships ON DELETE CASCADE`, `branch_id uuid NOT NULL FK → tenancy.branches`, `created_at` — **PK `(membership_id, branch_id)`** |
| `invites` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `email varchar(255) NOT NULL`, `role_id uuid NOT NULL FK → memberships.roles`, `scope_type varchar(32) NOT NULL DEFAULT 'BRANCH'`, `scope_ids uuid[] NOT NULL DEFAULT '{}'` (**intentional no-FK exception**: pre-acceptance snapshot, converted to explicit FK-backed access rows on acceptance), `token_hash varchar(255) NOT NULL UNIQUE`, `expires_at timestamptz NOT NULL` (+72 h), `consumed_at timestamptz`, `invited_by uuid NOT NULL FK → identity.users`, `created_at` |

### `tenancy`

| Table | Columns |
|---|---|
| `tenants` | `id uuid PK`, `name varchar(200) NOT NULL`, `country_code char(2) NOT NULL`, `status varchar(32) NOT NULL DEFAULT 'PENDING'` (`PENDING`/`APPROVED`/`REJECTED`/`SUSPENDED`), `created_at`, `updated_at` |
| `restaurants` *(brand)* | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants ON DELETE CASCADE`, `country_code char(2) NOT NULL`, `name_ar varchar(200) NOT NULL`, `name_en varchar(200) NOT NULL`, `status varchar(32) NOT NULL DEFAULT 'PENDING'`, `logo_url varchar(500)`, `primary_country char(2) NOT NULL`, `created_at`, `updated_at` |
| `branches` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `restaurant_id uuid NOT NULL FK → tenancy.restaurants ON DELETE CASCADE`, `country_code char(2) NOT NULL`, `time_zone varchar(64) NOT NULL DEFAULT 'Africa/Cairo'` (IANA), `label varchar(200) NOT NULL`, `address_text varchar(500) NOT NULL`, `city varchar(120) NOT NULL`, `lat numeric(10,7)`, `lng numeric(10,7)`, `location geography(Point,4326)` *(PostGIS only)*, `delivery_radius smallint`, `currency char(3) NOT NULL DEFAULT 'EGP'`, `status varchar(32) NOT NULL DEFAULT 'DRAFT'` (`DRAFT`/`OPEN`/`PAUSED`/`CLOSED`), `accept_orders boolean NOT NULL DEFAULT false`, `opens_at time`, `closes_at time`, `version integer NOT NULL DEFAULT 1`, `created_at`, `updated_at` |
| `branch_hours` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `branch_id uuid NOT NULL FK → tenancy.branches ON DELETE CASCADE`, `day_of_week smallint NOT NULL`, `opens_at time NOT NULL`, `closes_at time NOT NULL`, `schedule_type varchar(32) NOT NULL DEFAULT 'DEFAULT'` (`DEFAULT`/`RAMADAN`/`HOLIDAY`), `effective_date date` |
| `delivery_zones` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `branch_id uuid NOT NULL FK → tenancy.branches ON DELETE CASCADE`, `zone_type varchar(32) NOT NULL DEFAULT 'RADIUS'` (`RADIUS`/`POLYGON`), `radius_meters integer`, `polygon geography(Polygon,4326)` *(PostGIS only)* |

### `catalog`

| Table | Columns |
|---|---|
| `menus` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `restaurant_id uuid NOT NULL FK → tenancy.restaurants ON DELETE CASCADE`, `name_ar varchar(200) NOT NULL`, `name_en varchar(200) NOT NULL`, `is_active boolean NOT NULL DEFAULT true`, `schedule jsonb` *(P2)*, `created_at`, `updated_at` |
| `product_categories` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `restaurant_id uuid NOT NULL FK → tenancy.restaurants ON DELETE CASCADE`, `menu_id uuid NOT NULL FK → catalog.menus ON DELETE CASCADE`, `name_ar varchar(200) NOT NULL`, `name_en varchar(200) NOT NULL`, `created_at`, `updated_at` |
| `products` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `restaurant_id uuid NOT NULL FK → tenancy.restaurants ON DELETE CASCADE`, `category_id uuid NOT NULL FK → catalog.product_categories ON DELETE CASCADE`, `name_ar varchar(200) NOT NULL`, `name_en varchar(200) NOT NULL`, `description_ar text`, `description_en text`, `image_url varchar(500)`, `base_price_minor bigint NOT NULL`, `currency char(3) NOT NULL DEFAULT 'EGP'`, `version integer NOT NULL DEFAULT 1`, `created_at`, `updated_at` |
| `product_branch_details` | `id uuid PK`, `tenant_id uuid NOT NULL FK → tenancy.tenants`, `branch_id uuid NOT NULL FK → tenancy.branches ON DELETE CASCADE`, `product_id uuid NOT NULL FK → catalog.products ON DELETE CASCADE`, `price_minor bigint NOT NULL`, `is_available boolean NOT NULL DEFAULT true`, `stock bigint` *(P3 `CAT-07` nullable placeholder, not enforced in P1)*, `version integer NOT NULL DEFAULT 1`, `created_at`, `updated_at` — **UNIQUE `(branch_id, product_id)`** |

## 4. Constraints and indexes (each justified)

| Name | Definition | Why |
|---|---|---|
| `users_email_idx` | UNIQUE `identity.users (email)` | Login / uniqueness |
| `users_phone_idx` | UNIQUE `identity.users (phone)` (NULLs allowed) | Phone OTP / recovery must map to one account; E.164 normalized |
| `customer_addresses_default_idx` | UNIQUE `identity.customer_addresses (user_id) WHERE is_default` | At most one default address |
| `password_resets_user_idx` | `identity.password_resets (user_id, created_at DESC)` | Latest OTP lookup |
| `invites_token_hash_idx` | UNIQUE `memberships.invites (token_hash)` | Single-use invite lookup |
| `memberships_user_tenant_idx` | `memberships.memberships (user_id, tenant_id) WHERE status = 'ACTIVE'` | Authorization lookup per request |
| `member_branch_accesses_branch_idx` | `memberships.member_branch_accesses (branch_id)` | Branch-scope lookup |
| `branches_tenant_idx` | `tenancy.branches (tenant_id, restaurant_id)` | Restaurant/branch listings |
| `products_category_idx` | `catalog.products (category_id, created_at DESC, id DESC)` | Cursor-paginated menu |
| `product_branch_details_branch_product_idx` | UNIQUE `catalog.product_branch_details (branch_id, product_id)` | Per-branch price + availability |
| `audit_log_tenant_idx` | `identity.audit_log (tenant_id, occurred_at DESC)` | Audit trail by tenant |

## 5. Confirmed schema decisions

1. **Identifiers:** UUIDv7 generated in the app for every entity; **no BIGINT serial IDs** (blueprint §9.1).
2. **Timestamps:** mutable entities get `created_at` + `updated_at`; immutable junction/append-only tables get `created_at` only.
3. **Foreign keys:** every drawn relationship is a real PostgreSQL FK. Exceptions:
   - `invites.scope_ids uuid[]` — pre-acceptance snapshot (no direct FKs because the invite exists before scope rows; converted to FK-backed access rows on acceptance).
   - `audit_log.tenant_id` — append-only audit must survive tenant deletion (`actor_id` **is** a nullable FK with `ON DELETE SET NULL`, so referential integrity is enforced while audit rows survive user deletion).
4. **PostGIS:** create `location`/`polygon` columns conditionally if local Postgres has PostGIS; `lat`/`lng` numeric always exist.
5. **`product_branch_details.stock`:** nullable placeholder, not enforced in P1 (CAT-07 is P3).
6. **RLS:** enabled in a later hardening step once a non-owner DB role exists; every repository already scopes by `tenant_id`.
7. **Migration order (FK-safe):** `create_schemas` → `identity` → `tenancy` → `memberships` → `catalog`.

## 6. Next step
Implement `src/migrations/` in that order using Knex, then `npm run migrate` against the local Postgres from `.env`.
