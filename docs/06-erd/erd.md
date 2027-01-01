# ERD — `quick-bite-core-service`

Status: drafted · Source of truth: [`../food-delivery-platform-blueprint.md`](../food-delivery-platform-blueprint.md) (§8.1, §9). The previous system's schema was used as a **reference for useful field sets**, not as a contract; blueprint rules govern IDs, money, tenancy, time zones and auditability.

`quick-bite-core-service` owns **one PostgreSQL database**, with one schema per module (`identity`, `memberships`, `tenancy`, `catalog`). No other service reads it; no cart, order or payment tables exist here (§9.1, §8.1). All IDs are **UUIDv7 generated in the app** (blueprint §9.1 — never BIGINT serial); tenant-owned rows carry `tenant_id` and `country_code`.

**Timestamp convention:** mutable entities have `created_at` + `updated_at`; immutable junction / append-only tables (`role_permissions`, `member_restaurant_accesses`, `member_branch_accesses`, `password_resets`, `refresh_tokens`, `invites`, `audit_log`) have `created_at` only — no `updated_at`.

**FK convention:** every drawn relationship is a real PostgreSQL foreign key, except the documented exceptions: `invites.scope_ids uuid[]` (pre-acceptance snapshot, no direct FKs) and `audit_log.tenant_id` (append-only audit must survive tenant deletion). `audit_log.actor_id` is a **nullable FK → `identity.users` with `ON DELETE SET NULL`** — referential integrity without losing audit history on account deletion.

## 1. Entity relationships (drawn tables + connections)

Split by domain; shared entities (`USERS`, `TENANTS`, `RESTAURANTS`, `BRANCHES`, `PRODUCTS`) appear as anchors across diagrams to show continuity. Column types here are abbreviated; exact PostgreSQL types are in [`database-schema.md`](database-schema.md).

### 1.1 Identity & auth (`identity` schema)

```mermaid
erDiagram
    USERS ||--o{ CUSTOMER_ADDRESSES : "has"
    USERS ||--o{ PASSWORD_RESETS : "requests"
    USERS ||--o{ REFRESH_TOKENS : "owns"
    USERS ||--o{ AUDIT_LOG : "actor (nullable FK, ON DELETE SET NULL)"

    USERS {
        uuid id PK
        varchar name
        varchar email UK
        varchar phone UK
        varchar password_hash
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }
    CUSTOMER_ADDRESSES {
        uuid id PK
        uuid user_id FK
        varchar label
        varchar type
        char country_code
        varchar city
        varchar street
        varchar building
        varchar apartment_number
        numeric lat
        numeric lng
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
    }
    PASSWORD_RESETS {
        uuid id PK
        uuid user_id FK
        varchar otp_hash
        timestamptz expires_at
        timestamptz created_at
        timestamptz consumed_at
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        uuid token_family_id
        varchar token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }
    AUDIT_LOG {
        uuid id PK
        uuid actor_id FK
        uuid tenant_id
        varchar action
        varchar target_type
        varchar target_id
        jsonb before
        jsonb after
        timestamptz occurred_at
    }
```

### 1.2 Access control (`memberships` schema)

`USERS` and `TENANTS` are **anchor entities** here (no repeated column blocks): `USERS` is fully defined in 1.1, `TENANTS` in 1.3. The user↔tenant relation is **many-to-many through `MEMBERSHIPS`** (a customer has no membership; a staff member can belong to multiple tenants).

```mermaid
erDiagram
    USERS ||--o{ MEMBERSHIPS : "has"
    TENANTS ||--o{ MEMBERSHIPS : "has"
    TENANTS ||--o{ INVITES : "issues"
    USERS ||--o{ INVITES : "sent_by"
    ROLES ||--o{ INVITES : "grants"
    ROLES ||--o{ MEMBERSHIPS : "assigned_as"
    ROLES ||--o{ ROLE_PERMISSIONS : "has"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "in"
    MEMBERSHIPS ||--o{ MEMBER_RESTAURANT_ACCESSES : "scopes"
    MEMBERSHIPS ||--o{ MEMBER_BRANCH_ACCESSES : "scopes"

    ROLES {
        uuid id PK
        varchar name UK
        varchar scope_level
        timestamptz created_at
    }
    PERMISSIONS {
        uuid id PK
        varchar resource
        varchar action
        timestamptz created_at
    }
    ROLE_PERMISSIONS {
        uuid role_id PK,FK
        uuid permission_id PK,FK
        timestamptz created_at
    }
    MEMBERSHIPS {
        uuid id PK
        uuid user_id FK
        uuid tenant_id FK
        uuid role_id FK
        varchar status
        timestamptz revoked_at
        timestamptz created_at
        timestamptz updated_at
    }
    MEMBER_RESTAURANT_ACCESSES {
        uuid membership_id PK,FK
        uuid restaurant_id PK,FK
        timestamptz created_at
    }
    MEMBER_BRANCH_ACCESSES {
        uuid membership_id PK,FK
        uuid branch_id PK,FK
        timestamptz created_at
    }
    INVITES {
        uuid id PK
        uuid tenant_id FK
        varchar email
        uuid role_id FK
        varchar scope_type
        uuid_array scope_ids
        varchar token_hash UK
        timestamptz expires_at
        timestamptz consumed_at
        uuid invited_by FK
        timestamptz created_at
    }
```

`MEMBER_RESTAURANT_ACCESSES.restaurant_id` and `MEMBER_BRANCH_ACCESSES.branch_id` are real FKs to `RESTAURANTS` / `BRANCHES` in diagram 1.3. **Intentional exception:** `INVITES.scope_ids uuid[]` has no direct FKs — it is a pre-acceptance snapshot of restaurant/branch ids (the invite exists before membership/scope rows do); on acceptance it is validated and converted into explicit FK-backed access rows.

### 1.3 Tenancy & catalog (`tenancy` + `catalog` schemas)

```mermaid
erDiagram
    TENANTS ||--o{ RESTAURANTS : "owns"
    RESTAURANTS ||--o{ BRANCHES : "has"
    BRANCHES ||--o{ BRANCH_HOURS : "schedules"
    BRANCHES ||--o{ DELIVERY_ZONES : "has"
    RESTAURANTS ||--o{ MENUS : "has"
    MENUS ||--o{ PRODUCT_CATEGORIES : "contains"
    PRODUCT_CATEGORIES ||--o{ PRODUCTS : "contains"
    BRANCHES ||--o{ PRODUCT_BRANCH_DETAILS : "prices"
    PRODUCTS ||--o{ PRODUCT_BRANCH_DETAILS : "priced_by"

    TENANTS {
        uuid id PK
        varchar name
        char country_code
        varchar status
        timestamptz created_at
        timestamptz updated_at
    }
    RESTAURANTS {
        uuid id PK
        uuid tenant_id FK
        char country_code
        varchar name_ar
        varchar name_en
        varchar status
        varchar logo_url
        char primary_country
        timestamptz created_at
        timestamptz updated_at
    }
    BRANCHES {
        uuid id PK
        uuid tenant_id FK
        uuid restaurant_id FK
        char country_code
        varchar time_zone
        varchar label
        varchar address_text
        varchar city
        numeric lat
        numeric lng
        geography location
        smallint delivery_radius
        char currency
        varchar status
        boolean accept_orders
        time opens_at
        time closes_at
        integer version
        timestamptz created_at
        timestamptz updated_at
    }
    BRANCH_HOURS {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        smallint day_of_week
        time opens_at
        time closes_at
        varchar schedule_type
        date effective_date
    }
    DELIVERY_ZONES {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        varchar zone_type
        integer radius_meters
        geography polygon
    }
    MENUS {
        uuid id PK
        uuid tenant_id FK
        uuid restaurant_id FK
        varchar name_ar
        varchar name_en
        boolean is_active
        jsonb schedule
        timestamptz created_at
        timestamptz updated_at
    }
    PRODUCT_CATEGORIES {
        uuid id PK
        uuid tenant_id FK
        uuid restaurant_id FK
        uuid menu_id FK
        varchar name_ar
        varchar name_en
        timestamptz created_at
        timestamptz updated_at
    }
    PRODUCTS {
        uuid id PK
        uuid tenant_id FK
        uuid restaurant_id FK
        uuid category_id FK
        varchar name_ar
        varchar name_en
        text description_ar
        text description_en
        varchar image_url
        bigint base_price_minor
        char currency
        integer version
        timestamptz created_at
        timestamptz updated_at
    }
    PRODUCT_BRANCH_DETAILS {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        uuid product_id FK
        bigint price_minor
        boolean is_available
        bigint stock
        integer version
        timestamptz created_at
        timestamptz updated_at
    }
```

## 2. Tables per module

| Schema | Tables |
|---|---|
| `identity` | `users`, `customer_addresses`, `password_resets`, `refresh_tokens`, `audit_log` |
| `memberships` | `invites`, `memberships`, `member_restaurant_accesses`, `member_branch_accesses`, `roles`, `permissions`, `role_permissions` |
| `tenancy` | `tenants`, `restaurants`, `branches`, `branch_hours`, `delivery_zones` |
| `catalog` | `menus`, `product_categories`, `products`, `product_branch_details` |

Key columns (blueprint rules applied to the reference field sets):

- **`users`**: `id`, `name`, `email` (unique), `phone` (**unique**, nullable, normalized E.164 e.g. `+2010...`, `+9665...`, `+9715...`), `password_hash` (Argon2id), `status`, `created_at`, `updated_at`. Platform admin is a **role/membership**, not a `system_role` enum driving authorization (§2).
- **`customer_addresses`**: `id`, `user_id`, `label`, `type` (`HOME`, `WORK`, `OTHER`), `country_code`, `city`, `street`, `building`, `apartment_number`, `lat numeric(10,7)`, `lng numeric(10,7)`, `is_default`, `created_at`, `updated_at`.
- **`password_resets`**: `id`, `user_id`, `otp_hash` (keyed hash with server-side secret — never plaintext), `expires_at` (5 min), `created_at`, `consumed_at` (single-use).
- **`refresh_tokens`**: `id`, `user_id`, `token_family_id`, `token_hash`, `expires_at`, `revoked_at`, `created_at`.
- **`invites`**: `id` (UUIDv7), `tenant_id`, `email`, `role_id`, `scope_type` (`TENANT`, `RESTAURANT`, `BRANCH`), `scope_ids uuid[]` (snapshot of restaurant/branch ids, converted to explicit access rows on acceptance), `token_hash` (never plaintext), `expires_at` (72 h), `consumed_at`, `invited_by` (user_id), `created_at`. Single-use conditional claim; no self-signup into a tenant without an invite.
- **`roles`**: `id`, `name`, `scope_level` (`TENANT`, `RESTAURANT`, `BRANCH`), `created_at`.
- **`permissions`**: `id`, `resource`, `action` (derived string `resource:action`, e.g. `menu:write`), `created_at`.
- **`role_permissions`**: `role_id`, `permission_id`, `created_at` — PK `(role_id, permission_id)`.
- **`memberships`**: `id`, `user_id`, `tenant_id`, `role_id`, `status` (`ACTIVE`, `REVOKED`), `revoked_at`, `created_at`, `updated_at`.
- **`member_restaurant_accesses`**: `membership_id`, `restaurant_id`, `created_at` — PK `(membership_id, restaurant_id)`.
- **`member_branch_accesses`**: `membership_id`, `branch_id`, `created_at` — PK `(membership_id, branch_id)`.
  - Scope rule: `scope_level = TENANT` → no access rows; `RESTAURANT` → rows in `member_restaurant_accesses`; `BRANCH` → rows in `member_branch_accesses`. Explicit FKs instead of a `scope_ids uuid[]` array.
- **`tenants`**: `id`, `name`, `country_code`, `status` (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`), `created_at`, `updated_at`.
- **`restaurants`** (brand): `id`, `tenant_id`, `country_code`, `name_ar`, `name_en`, `status`, `logo_url`, `primary_country`, `created_at`, `updated_at`.
- **`branches`**: `id`, `tenant_id`, `restaurant_id`, `country_code`, `time_zone` (IANA, e.g. `Africa/Cairo`), `label`, `address_text`, `city`, `lat numeric(10,7)`, `lng numeric(10,7)`, `location geography(Point,4326)`, `delivery_radius smallint`, `currency char(3)`, `status` (`DRAFT`, `OPEN`, `PAUSED`, `CLOSED`), `accept_orders boolean`, `opens_at time`, `closes_at time`, `version`, `created_at`, `updated_at`.
  - `opens_at`/`closes_at` are the simple daily default; `branch_hours` holds weekly schedules, Ramadan and holiday overrides (TEN-03, §4.2). `commission` is **not** on the branch row — it belongs to subscription/billing config (TEN-04/05).
- **`branch_hours`**: `id`, `tenant_id`, `branch_id`, `day_of_week`, `opens_at`, `closes_at`, `schedule_type` (`DEFAULT`, `RAMADAN`, `HOLIDAY`), `effective_date` (nullable).
- **`delivery_zones`**: `id`, `tenant_id`, `branch_id`, `zone_type` (`RADIUS`, `POLYGON`), `radius_meters`, `polygon geography(Polygon,4326)`.
- **`menus`**: `id`, `tenant_id`, `restaurant_id`, `name_ar`, `name_en`, `is_active`, `schedule` (P2).
- **`product_categories`**: `id`, `tenant_id`, `restaurant_id`, `menu_id`, `name_ar`, `name_en`, `created_at`, `updated_at`.
- **`products`**: `id`, `tenant_id`, `restaurant_id`, `category_id`, `name_ar`, `name_en`, `description_ar`, `description_en`, `image_url`, `base_price_minor bigint`, `currency char(3)`, `version`, `created_at`, `updated_at`.
- **`product_branch_details`** (replaces `branch_item_overrides`): `id`, `tenant_id`, `branch_id`, `product_id`, `price_minor bigint`, `is_available boolean`, `stock bigint NULL` *(P3 `CAT-07` — nullable placeholder, not enforced in P1)*, `version`, `created_at`, `updated_at` — **unique `(branch_id, product_id)`**.

`audit_log` is separate from application logs: who did what, to which record, when (§15).

**Future extension (not in P1):** customer membership / VIP tiers are not modeled yet. Do **not** add them to `memberships` (which is RBAC-only). Keep `users` free of a closed account-type enum so a later `customer_tiers` table or nullable `tier_id` on a customer profile can be introduced without a breaking migration; any benefits are evaluated by `promotions` / `ordering`.

## 3. Indexes and why they exist

```sql
-- login / uniqueness (UNIQUE allows multiple NULL phones for email-only accounts)
CREATE UNIQUE INDEX users_email_idx ON identity.users (email);
CREATE UNIQUE INDEX users_phone_idx ON identity.users (phone);
-- one default address per customer
CREATE UNIQUE INDEX customer_addresses_default_idx
  ON identity.customer_addresses (user_id) WHERE is_default;
-- latest password reset attempts for a user
CREATE INDEX password_resets_user_idx ON identity.password_resets (user_id, created_at DESC);
-- invite token lookup
CREATE UNIQUE INDEX invites_token_hash_idx ON memberships.invites (token_hash);
-- authorization lookup for a user in a tenant
CREATE INDEX memberships_user_tenant_idx ON memberships.memberships (user_id, tenant_id) WHERE status = 'ACTIVE';
-- branch scope lookup
CREATE INDEX member_branch_accesses_branch_idx ON memberships.member_branch_accesses (branch_id);
-- restaurant / branch listings for a tenant
CREATE INDEX branches_tenant_idx ON tenancy.branches (tenant_id, restaurant_id);
-- cursor-paginated product listing in a category
CREATE INDEX products_category_idx ON catalog.products (category_id, created_at DESC, id DESC);
-- per-branch price + availability lookup (also unique)
CREATE UNIQUE INDEX product_branch_details_branch_product_idx
  ON catalog.product_branch_details (branch_id, product_id);
-- audit trail by tenant
CREATE INDEX audit_log_tenant_idx ON identity.audit_log (tenant_id, created_at DESC);
```

Every index costs write speed; record the reason for any new one. Practice: seed millions of rows, compare `EXPLAIN (ANALYZE, BUFFERS)` before and after, enable `pg_stat_statements`, hunt N+1, learn composite column order, covering/GIN/GiST indexes (§9.3).

Monthly range partitioning (§9.6) applies to `orders`, `order_status_history` and `driver_locations` in the other services — **`quick-bite-core-service` tables are not partitioned in the first slice.**

## 4. Transactions, concurrency, isolation (§9.4)

| Case | Technique |
|---|---|
| Availability toggle / price edit | Optimistic `WHERE id = :id AND version = :version` (or expected-state condition) |
| Restaurant status / tenant approval | Conditional `WHERE status = :expected` + `version` increment |
| Unique branch product details | Unique index `(branch_id, product_id)` |
| Password reset single-use | Conditional claim `WHERE user_id = :u AND consumed_at IS NULL AND expires_at > now()` |
| Invite acceptance single-use | Conditional claim `WHERE token_hash = :h AND consumed_at IS NULL AND expires_at > now()` + membership creation in one transaction |
| Sensitive action + audit entry | Both written in the same transaction |

- Default isolation: **Read Committed**. Raise it only for a case you can demonstrate.
- Lock rows in a consistent order (e.g. by product id). On SQLSTATE `40P01` (deadlock) or `40001` (serialization failure), retry the whole transaction with backoff, limited attempts.
- Keep transactions short. **Never call an external API inside one.**
- **RLS** is a second wall for tenant isolation: `SET LOCAL` the tenant inside each transaction, connect as a non-owner role (§9.6).
- Read replicas (Phase 7): for a few seconds after a write, read that user's data from the primary to avoid replication-lag bugs (§9.5).
