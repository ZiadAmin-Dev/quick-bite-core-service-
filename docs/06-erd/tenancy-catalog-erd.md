# ERD 1.3 — Tenancy & Catalog (`tenancy` + `catalog` schemas)

Part of [`erd.md`](erd.md) index · Physical types in [`database-schema.md`](database-schema.md).

**Hierarchy:** `Tenant (organization) → Restaurant (brand) → Branch (physical location)` and `Restaurant → Menu → Product Category → Product`, with **per-branch price/availability** in `product_branch_details`.

## Drawn tables & connections

`TENANTS` is an anchor in [`memberships-erd.md`](memberships-erd.md); its full definition is here.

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

---

## Table by table (`tenancy` schema)

### `tenants` — the restaurant organization (NOT a user)
**What it is:** the SaaS customer company that owns one or more restaurant brands and branches, and belongs to one country. Users connect to tenants through `memberships` (see [`memberships-erd.md`](memberships-erd.md)).

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `name` | `varchar(200)` | NOT NULL | | Organization name |
| `country_code` | `char(2)` | NOT NULL | | Enum: `EG`, `SA`, `AE` (blueprint §19 cells) |
| `status` | `varchar(32)` | NOT NULL `'PENDING'` | | Enum: `PENDING` (applied), `APPROVED`, `REJECTED`, `SUSPENDED` — approval gate checks this on every request |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `restaurants` — a brand inside a tenant
**What it is:** one restaurant concept/brand owned by the tenant (e.g. "Al-Mool Grill"). A tenant can own multiple brands.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id ON DELETE CASCADE` | Owning organization |
| `country_code` | `char(2)` | NOT NULL | | `EG`, `SA`, `AE` |
| `name_ar` / `name_en` | `varchar(200)` | NOT NULL | | Bilingual names (CAT-01) |
| `status` | `varchar(32)` | NOT NULL `'PENDING'` | | Enum: `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` |
| `logo_url` | `varchar(500)` | nullable | | Object storage / CDN URL |
| `primary_country` | `char(2)` | NOT NULL | | `EG`, `SA`, `AE` |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `branches` — a physical location of a brand
**What it is:** one restaurant branch with location, delivery radius, hours, status and IANA time zone. **Different branches of the same brand can have different prices for the same product** via `product_branch_details`.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `restaurant_id` | `uuid` | NOT NULL | FK → `restaurants.id ON DELETE CASCADE` | Brand |
| `country_code` | `char(2)` | NOT NULL | | `EG`, `SA`, `AE` |
| `time_zone` | `varchar(64)` | NOT NULL `'Africa/Cairo'` | | IANA: `Africa/Cairo`, `Asia/Riyadh`, `Asia/Dubai` — never hard-code offsets (Cairo has DST) |
| `label` | `varchar(200)` | NOT NULL | | Branch display name |
| `address_text` | `varchar(500)` | NOT NULL | | |
| `city` | `varchar(120)` | NOT NULL | | |
| `lat` / `lng` | `numeric(10,7)` | nullable | | Always present; used for geo lookup |
| `location` | `geography(Point,4326)` | nullable | | **PostGIS only** (conditional migration) |
| `delivery_radius` | `smallint` | nullable | | Radius in meters (simple zone) |
| `currency` | `char(3)` | NOT NULL `'EGP'` | | Enum: `EGP`, `SAR`, `AED` |
| `status` | `varchar(32)` | NOT NULL `'DRAFT'` | | Enum: `DRAFT`, `OPEN`, `PAUSED` (busy mode), `CLOSED` |
| `accept_orders` | `boolean` | NOT NULL `false` | | Set true when `OPEN` |
| `opens_at` / `closes_at` | `time` | nullable | | Simple daily default; full schedule in `branch_hours` |
| `version` | `integer` | NOT NULL `1` | | Optimistic concurrency (`WHERE id = :id AND version = :version` → `409`) |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `branch_hours` — weekly / Ramadan / holiday schedule (TEN-03)
**What it is:** opening hours per day with overrides for Ramadan (iftar/suhoor) and holidays.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `branch_id` | `uuid` | NOT NULL | FK → `branches.id ON DELETE CASCADE` | |
| `day_of_week` | `smallint` | NOT NULL | | `0`–`6` (Sunday–Saturday) |
| `opens_at` / `closes_at` | `time` | NOT NULL | | Local branch time (IANA `time_zone`) |
| `schedule_type` | `varchar(32)` | NOT NULL `'DEFAULT'` | | Enum: `DEFAULT`, `RAMADAN`, `HOLIDAY` |
| `effective_date` | `date` | nullable | | Date override for holiday/Ramadan |

### `delivery_zones` — delivery area per branch (TEN-02)
**What it is:** circular radius or polygon zone used by `Catalog.GetBranch` to check whether an address is deliverable.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `branch_id` | `uuid` | NOT NULL | FK → `branches.id ON DELETE CASCADE` | |
| `zone_type` | `varchar(32)` | NOT NULL `'RADIUS'` | | Enum: `RADIUS`, `POLYGON` |
| `radius_meters` | `integer` | nullable | | Used when `RADIUS` |
| `polygon` | `geography(Polygon,4326)` | nullable | | **PostGIS only**; used when `POLYGON` (P2) |

---

## Table by table (`catalog` schema)

### `menus` — a menu of a restaurant brand
**What it is:** groups categories (e.g. "Default", "Breakfast", "Iftar").

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `restaurant_id` | `uuid` | NOT NULL | FK → `restaurants.id ON DELETE CASCADE` | |
| `name_ar` / `name_en` | `varchar(200)` | NOT NULL | | Bilingual |
| `is_active` | `boolean` | NOT NULL `true` | | |
| `schedule` | `jsonb` | nullable | | Scheduled menus (P2, CAT-04) |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `product_categories` — category inside a menu
**What it is:** e.g. "Appetizers", "Grills", "Desserts" (CAT-01).

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `restaurant_id` | `uuid` | NOT NULL | FK → `restaurants.id ON DELETE CASCADE` | |
| `menu_id` | `uuid` | NOT NULL | FK → `menus.id ON DELETE CASCADE` | |
| `name_ar` / `name_en` | `varchar(200)` | NOT NULL | | Bilingual |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `products` — a sellable item (base price)
**What it is:** a dish with bilingual text, image and base price. Per-branch price overrides live in `product_branch_details`.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `restaurant_id` | `uuid` | NOT NULL | FK → `restaurants.id ON DELETE CASCADE` | |
| `category_id` | `uuid` | NOT NULL | FK → `product_categories.id ON DELETE CASCADE` | |
| `name_ar` / `name_en` | `varchar(200)` | NOT NULL | | Bilingual (CAT-01) |
| `description_ar` / `description_en` | `text` | nullable | | Bilingual |
| `image_url` | `varchar(500)` | nullable | | CDN/pre-signed URL |
| `base_price_minor` | `bigint` | NOT NULL | | **Integer minor units** (piasters/halalas) — never decimal/float |
| `currency` | `char(3)` | NOT NULL `'EGP'` | | Enum: `EGP`, `SAR`, `AED` |
| `version` | `integer` | NOT NULL `1` | | Optimistic concurrency on price/text edits |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `product_branch_details` — per-branch price, availability, stock (CAT-03)
**What it is:** **one row per `(branch_id, product_id)`** — this is how *every branch can have a different price for the same product*, plus its own "sold out" flag. When a row exists, `price_minor` overrides `products.base_price_minor` for quotes (`Catalog.QuoteCart`).

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenants.id` | |
| `branch_id` | `uuid` | NOT NULL | FK → `branches.id ON DELETE CASCADE` | UNIQUE `(branch_id, product_id)` |
| `product_id` | `uuid` | NOT NULL | FK → `products.id ON DELETE CASCADE` | UNIQUE `(branch_id, product_id)` |
| `price_minor` | `bigint` | NOT NULL | | Integer minor units + product currency |
| `is_available` | `boolean` | NOT NULL `true` | | `false` = "sold out"; conditional toggle with `version` → `409` on conflict |
| `stock` | `bigint` | nullable | | **P3 `CAT-07` placeholder**, not enforced in P1 |
| `version` | `integer` | NOT NULL `1` | | Optimistic concurrency |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |
