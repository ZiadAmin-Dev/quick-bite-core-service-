# ERD 1.1 — Identity & Auth (`identity` schema)

Part of [`erd.md`](erd.md) index · Physical types in [`database-schema.md`](database-schema.md).

## Drawn tables & connections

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
        varchar actor_type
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

`USERS` is the root of this schema: every other table points back to one user. `AUDIT_LOG.tenant_id` is an intentional no-FK column (see exceptions below).

---

## Table by table

### `users` — one human account
**What it is:** a login account in the system. One `users` row can be a **customer** (no tenant membership), a **restaurant/branch staff member** (one or more `memberships` rows), or a **Platform Admin**. A user is **not** a tenant (see [`memberships-erd.md`](memberships-erd.md)).

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 generated in app (`src/lib/utils/id.ts`) |
| `name` | `varchar(200)` | NOT NULL | | Display name |
| `email` | `varchar(255)` | NOT NULL | UNIQUE | Lowercased login identifier |
| `phone` | `varchar(32)` | nullable | UNIQUE | E.164 normalized (`+2010...`, `+9665...`, `+9715...`); UNIQUE allows multiple NULLs for email-only users; required for phone OTP later |
| `password_hash` | `varchar(255)` | NOT NULL | | Argon2id hash — never plaintext |
| `status` | `varchar(32)` | NOT NULL `'ACTIVE'` | | Enum: `ACTIVE`, `SUSPENDED`, `DELETED` (soft-delete / IAM-07) |
| `created_at` | `timestamptz` | NOT NULL `now()` | | UTC |
| `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `customer_addresses` — saved delivery addresses (IAM-04)
**What it is:** addresses owned by a customer; one can be the default.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `user_id` | `uuid` | NOT NULL | FK → `users.id ON DELETE CASCADE` | Owner |
| `label` | `varchar(100)` | NOT NULL | | e.g. "Home", "Office" |
| `type` | `varchar(32)` | NOT NULL `'HOME'` | | Enum: `HOME`, `WORK`, `OTHER` |
| `country_code` | `char(2)` | NOT NULL | | ISO-3166: `EG`, `SA`, `AE` |
| `city` | `varchar(120)` | NOT NULL | | |
| `street` | `varchar(255)` | NOT NULL | | |
| `building` | `varchar(100)` | nullable | | |
| `apartment_number` | `varchar(50)` | nullable | | |
| `lat` | `numeric(10,7)` | nullable | | Map pin latitude |
| `lng` | `numeric(10,7)` | nullable | | Map pin longitude |
| `is_default` | `boolean` | NOT NULL `false` | Partial UNIQUE `(user_id) WHERE is_default` | At most one default address per user |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

### `password_resets` — single-use email OTP (IAM-03)
**What it is:** 5-minute, single-use password reset OTP hash for a user.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `user_id` | `uuid` | NOT NULL | FK → `users.id ON DELETE CASCADE` | |
| `otp_hash` | `varchar(255)` | NOT NULL | | Keyed HMAC-SHA256 of 6-digit OTP — never plaintext |
| `expires_at` | `timestamptz` | NOT NULL | | `created_at + 5 min` (`OTP_TTL_MINUTES`) |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable record |
| `consumed_at` | `timestamptz` | nullable | | NULL = unused; set atomically with `WHERE consumed_at IS NULL AND expires_at > now()` |

### `refresh_tokens` — rotating refresh token state (IAM-02, ADR 0004)
**What it is:** durable server-side state for long-lived refresh tokens carried in the `__Host-refresh` HttpOnly cookie. **No `access_tokens` table** — access tokens are stateless JWTs (~15 min). Rotation, reuse detection, and logout one/all devices require this table.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `user_id` | `uuid` | NOT NULL | FK → `users.id ON DELETE CASCADE` | |
| `token_family_id` | `uuid` | NOT NULL | | Groups a chain of rotated tokens; replay of a revoked token revokes the whole family |
| `token_hash` | `varchar(255)` | NOT NULL | UNIQUE | SHA-256 of raw token — never plaintext |
| `expires_at` | `timestamptz` | NOT NULL | | `created_at + REFRESH_EXPIRES_IN` (~30 days) |
| `revoked_at` | `timestamptz` | nullable | | NULL = active; set on rotation / logout / revoke / password reset |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable record |

### `audit_log` — append-only sensitive-action trail (ADM-02, §15)
**What it is:** "who did what, to which record, when" — written in the **same transaction** as the sensitive action (approvals, suspensions, invites, revocations, password resets, price changes). Never update or delete rows.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `actor_type` | `varchar(16)` | NOT NULL | | Enum: `USER` (human account), `SYSTEM` (worker/job), `GUEST` (pre-auth/anonymous). Explicitly explains a NULL `actor_id` |
| `actor_id` | `uuid` | nullable | FK → `users.id ON DELETE SET NULL` | Set when `actor_type = USER`; NULL for `SYSTEM`/`GUEST`. `SET NULL` is a fallback for hard erasure (soft delete keeps `users` rows, so it rarely fires) |
| `tenant_id` | `uuid` | nullable | — *(intentional no-FK)* | Append-only audit must survive tenant deletion |
| `action` | `varchar(120)` | NOT NULL | | Dotted event name, e.g. `tenant.approve`, `member.invite`, `password.reset` |
| `target_type` | `varchar(100)` | NOT NULL | | Polymorphic entity name: `user`, `tenant`, `branch`, `product`, … |
| `target_id` | `varchar(64)` | nullable | | Polymorphic (cannot be an FK) |
| `before` / `after` | `jsonb` | nullable | | Snapshot of changed fields; no secrets |
| `occurred_at` | `timestamptz` | NOT NULL `now()` | | Indexed `(tenant_id, occurred_at DESC)` |
