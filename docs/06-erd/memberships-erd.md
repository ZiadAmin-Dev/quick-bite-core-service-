# ERD 1.2 — Access Control (`memberships` schema)

Part of [`erd.md`](erd.md) index · Physical types in [`database-schema.md`](database-schema.md).

## First: User vs Tenant vs Membership (the core concept)

| Concept | What it actually is | Example |
|---|---|---|
| **User** (`identity.users`) | A **human login account** (customer, staff, or Platform Admin). Defined fully in [`identity-erd.md`](identity-erd.md). | `Ziad`, `sara@example.com` |
| **Tenant** (`tenancy.tenants`) | A **restaurant organization / company** — the SaaS customer that owns brands and branches. Defined fully in [`tenancy-catalog-erd.md`](tenancy-catalog-erd.md). | "Al-Mool Restaurants Group" |
| **Membership** (`memberships.memberships`) | The **junction row** that connects a User to a Tenant with a role, status, and scope: *"this user works for this tenant as a Branch Manager at branch X"*. | `user=Ziad, tenant=Al-Mool, role=branch_manager` |

**Why does `TENANTS` have a relationship to `MEMBERSHIPS`?**
Not because a tenant *is* a membership — because **a tenant has many memberships (its staff)**. The relation between `USERS` and `TENANTS` is **many-to-many**, resolved through `MEMBERSHIPS`:

```
USERS  ||--o{  MEMBERSHIPS  }o--||  TENANTS

USERS (1)        → 0..* MEMBERSHIPS   (a customer has 0 memberships)
TENANTS (1)      → 0..* MEMBERSHIPS   (a tenant has many staff memberships)
MEMBERSHIPS (*)  → exactly 1 USERS + exactly 1 TENANTS
```
If we put `tenant_id` directly on `users`, one user could belong to only one restaurant organization and a customer couldn't exist without a tenant. That's why the separate table exists (blueprint §2: `user -> membership(tenant, role, scope) -> role -> permissions`).

## Drawn tables & connections

`USERS` (full definition in [`identity-erd.md`](identity-erd.md)) and `TENANTS` (full definition in [`tenancy-catalog-erd.md`](tenancy-catalog-erd.md)) are **anchor entities** here — their columns are not repeated.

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

`MEMBER_RESTAURANT_ACCESSES.restaurant_id` → `tenancy.restaurants`, `MEMBER_BRANCH_ACCESSES.branch_id` → `tenancy.branches` (real FKs). `INVITES.scope_ids` is the one intentional no-FK exception (explained below).

---

## Table by table

### `roles` — named job roles (seed data)
**What it is:** predefined role names and the maximum scope level that role can have. Roles are seeded/admin-managed; code checks **permissions**, never role names.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `name` | `varchar(64)` | NOT NULL | UNIQUE | Seed enum: `owner`, `restaurant_manager`, `branch_manager`, `staff`, `admin` |
| `scope_level` | `varchar(32)` | NOT NULL | | Enum: `TENANT` (whole org), `RESTAURANT` (assigned brands), `BRANCH` (assigned branches) |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Added for consistency |

### `permissions` — catalog of allowed actions
**What it is:** the permission strings checked by `assertPermission` in `src/lib/auth/rbac.ts`.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `resource` | `varchar(80)` | NOT NULL | UNIQUE `(resource, action)` | e.g. `menu`, `item`, `member`, `branch`, `tenant` |
| `action` | `varchar(80)` | NOT NULL | UNIQUE `(resource, action)` | e.g. `write`, `availability`, `invite`, `read`, `approve`, `suspend` |
| `created_at` | `timestamptz` | NOT NULL `now()` | | |

Derived permission string = `resource:action` (e.g. `menu:write`, `item:availability`, `member:invite`).

### `role_permissions` — which permissions each role has
**What it is:** immutable junction table assigning permissions to roles.

| Column | Type | Null / Default | Key | Notes |
|---|---|---|---|---|
| `role_id` | `uuid` | NOT NULL | PK, FK → `roles.id ON DELETE CASCADE` | |
| `permission_id` | `uuid` | NOT NULL | PK, FK → `permissions.id ON DELETE CASCADE` | |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable junction — no `updated_at` |

### `memberships` — user ↔ tenant + role + status
**What it is:** the core RBAC link. One row = "this user belongs to this tenant with this role and lifecycle status". Scope details live in the two access tables below.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 (`membershipId` in `req.user`) |
| `user_id` | `uuid` | NOT NULL | FK → `identity.users.id ON DELETE CASCADE` | The employer/staff user |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenancy.tenants.id` | The restaurant organization |
| `role_id` | `uuid` | NOT NULL | FK → `roles.id` | Role determines permissions |
| `status` | `varchar(32)` | NOT NULL `'ACTIVE'` | | Enum: `ACTIVE`, `REVOKED` |
| `revoked_at` | `timestamptz` | nullable | | Set on immediate revoke (IAM-05); invalidates refresh tokens |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL `now()` | | Mutable entity |

Indexed `(user_id, tenant_id) WHERE status = 'ACTIVE'` for the authorization lookup on every request.

### `member_restaurant_accesses` — assigned restaurants for `RESTAURANT` scope
**What it is:** immutable junction listing which brands a Restaurant Manager can manage. Empty when `role.scope_level = TENANT` (whole org) or `BRANCH`.

| Column | Type | Null / Default | Key | Notes |
|---|---|---|---|---|
| `membership_id` | `uuid` | NOT NULL | PK, FK → `memberships.id ON DELETE CASCADE` | |
| `restaurant_id` | `uuid` | NOT NULL | PK, FK → `tenancy.restaurants.id` | Real cross-schema FK |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable junction — no `updated_at` |

### `member_branch_accesses` — assigned branches for `BRANCH` scope
**What it is:** immutable junction listing which branches a Branch Manager or Staff member can act on.

| Column | Type | Null / Default | Key | Notes |
|---|---|---|---|---|
| `membership_id` | `uuid` | NOT NULL | PK, FK → `memberships.id ON DELETE CASCADE` | |
| `branch_id` | `uuid` | NOT NULL | PK, FK → `tenancy.branches.id` | Real cross-schema FK |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable junction — no `updated_at` |

Indexed on `(branch_id)` for branch-scope lookup.

### `invites` — single-use, expiring invitation tokens (IAM-05)
**What it is:** a token issued by an authorized member so a new staff user can join a tenant. **No self-signup into a tenant** — accepting an invite is the only way to create a membership.

| Column | Type | Null / Default | Key | Allowed values / notes |
|---|---|---|---|---|
| `id` | `uuid` | NOT NULL | PK | UUIDv7 |
| `tenant_id` | `uuid` | NOT NULL | FK → `tenancy.tenants.id` | Target organization |
| `email` | `varchar(255)` | NOT NULL | | Invitee email — must match on accept |
| `role_id` | `uuid` | NOT NULL | FK → `roles.id` | Role granted (cannot exceed inviter's scope) |
| `scope_type` | `varchar(32)` | NOT NULL `'BRANCH'` | | Enum: `TENANT`, `RESTAURANT`, `BRANCH` |
| `scope_ids` | `uuid[]` | NOT NULL `'{}'` | — *(intentional no-FK exception)* | **Why no direct FKs:** the invite is created *before* the invitee has a membership, so its scope is a snapshot array of restaurant/branch ids; on acceptance it is validated and converted into explicit FK-backed rows in `member_restaurant_accesses` / `member_branch_accesses` |
| `token_hash` | `varchar(255)` | NOT NULL | UNIQUE | Hashed single-use token — never plaintext |
| `expires_at` | `timestamptz` | NOT NULL | | `created_at + 72 h` (`INVITE_TTL_HOURS`) |
| `consumed_at` | `timestamptz` | nullable | | NULL = active; set atomically with `WHERE consumed_at IS NULL AND expires_at > now()` |
| `invited_by` | `uuid` | NOT NULL | FK → `identity.users.id` | Who issued the invite |
| `created_at` | `timestamptz` | NOT NULL `now()` | | Immutable record |
