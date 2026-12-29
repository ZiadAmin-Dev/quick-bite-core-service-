# State Machines — `quick-bite-core-service`

Status: drafted · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§2, §4.2, §8.1)

**Boundary:** only state owned by `quick-bite-core-service`. The **order lifecycle** (`PENDING_PAYMENT`, `PLACED`, `CONFIRMED`, …) belongs to the standalone `ordering` service (§4.1, §8.2), and delivery status belongs to `delivery` (§8.4). Neither is defined or stored here.

Every transition below is validated by one state machine, writes `audit_log` in the same transaction, and uses a conditional update on `(status, version)` — `0 rows affected` → `409` with current state.

## 1. Tenant / restaurant approval (TEN-01, ADM-01)

```mermaid
stateDiagram-v2
    [*] --> PENDING: restaurant applies
    PENDING --> APPROVED: admin approves
    PENDING --> REJECTED: admin rejects with reason
    APPROVED --> SUSPENDED: admin suspends
    SUSPENDED --> APPROVED: admin reinstates
    REJECTED --> [*]
```

| From | To | Actor | Permission / guard |
|---|---|---|---|
| — | `PENDING` | Owner applicant (after self-registering a plain `users` row) | Valid application data; **no owner membership active yet** |
| `PENDING` | `APPROVED` | Platform Admin | `tenant:approve`; activates tenant-scoped owner membership, emits `TenantApproved` (Phase 3–4) |
| `PENDING` | `REJECTED` | Platform Admin | `tenant:approve`, reason required; applicant may edit and reapply |
| `APPROVED` | `SUSPENDED` | Platform Admin | `tenant:suspend`, reason required; blocks tenant access immediately |
| `SUSPENDED` | `APPROVED` | Platform Admin | `tenant:suspend` |

**Approval gate:** login works in `PENDING`, `REJECTED` and `SUSPENDED` so the user can read status (`GET /v1/me`), but `requirePermission` denies every tenant-scoped action with `403 TENANT_PENDING_APPROVAL` (or `403 TENANT_SUSPENDED`), checked on **every request**, not just at token issue.

## 2. Branch status (TEN-02, TEN-03)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: owner creates branch
    DRAFT --> OPEN: owner/manager publishes
    OPEN --> PAUSED: busy mode / holidays
    PAUSED --> OPEN: reopen
    OPEN --> CLOSED: close branch
    PAUSED --> CLOSED: close branch
    CLOSED --> OPEN: reopen
```

| From | To | Actor | Permission / guard |
|---|---|---|---|
| — | `DRAFT` | Owner / Restaurant Manager | `branch:write` + tenant scope |
| `DRAFT` / `PAUSED` / `CLOSED` | `OPEN` | Owner / Restaurant Manager / Branch Manager | `branch:write` + scope; emits `BranchStatusChanged` |
| `OPEN` | `PAUSED` | Owner / Restaurant Manager / Branch Manager | `branch:write` + scope (temporary pause / busy mode) |
| `OPEN` / `PAUSED` | `CLOSED` | Owner / Restaurant Manager | `branch:write` + scope |

`is_open` reflects `status = 'OPEN'`; opening hours and Ramadan schedule are separate configuration checked by `Catalog.GetBranch` for `ordering`.

## 3. Product / branch item availability (CAT-03)

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: product published
    AVAILABLE --> SOLD_OUT: toggle sold out
    SOLD_OUT --> AVAILABLE: restock
```

| From | To | Actor | Permission / guard |
|---|---|---|---|
| `AVAILABLE` | `SOLD_OUT` | Owner / Rest. Mgr / Branch Mgr / Staff | `item:availability` + branch scope |
| `SOLD_OUT` | `AVAILABLE` | Owner / Rest. Mgr / Branch Mgr / Staff | `item:availability` + branch scope |

Conditional update on `product_branch_details` with expected `is_available` and `version`; emits `ItemAvailabilityChanged` (Phase 3–4) so `ordering` and the menu cache see the change.

## 4. Membership lifecycle and revocation (IAM-05)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: invite accepted
    ACTIVE --> REVOKED: authorized inviter revokes
```

`memberships.status` (`ACTIVE`, `REVOKED`) + `revoked_at`: revocation is one-way and immediate — permission checks fail and refresh tokens are invalidated on the next sensitive action (no waiting for access-token expiry). Re-inviting creates a fresh membership/invite. Written to `audit_log` in the same transaction.

## 5. Password reset token (IAM-03, `password_resets`)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: request OTP (otp_hash, expires_at = now() + 5 min)
    ACTIVE --> CONSUMED: verify OTP + set new password
    ACTIVE --> EXPIRED: 5 min elapsed
```

| From | To | Actor | Guard |
|---|---|---|---|
| — | `ACTIVE` | User (email) | Rate limited per email/IP; OTP stored only as `otp_hash`, `consumed_at IS NULL` |
| `ACTIVE` | `CONSUMED` | User (email + OTP + new password) | Conditional claim `WHERE consumed_at IS NULL AND expires_at > now()`; verify `otp_hash`; revoke all refresh tokens; write `audit_log` |
| `ACTIVE` | `EXPIRED` | Time | `expires_at <= now()`; cannot be consumed |

`CONSUMED` and `EXPIRED` are terminal; request a new OTP to retry (subject to rate limits).

## 6. Invite token (IAM-05, `invites`)

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: inviter creates invite (token_hash, expires_at = now() + 72 h)
    ACTIVE --> ACCEPTED: invitee registers/logs in and accepts
    ACTIVE --> EXPIRED: 72 h elapsed
    ACTIVE --> CANCELLED: inviter cancels
```

| From | To | Actor | Guard |
|---|---|---|---|
| — | `ACTIVE` | Owner / Rest. Mgr / Branch Mgr (`member:invite`) | Role and scope must be within inviter's own; `token_hash` stored, never plaintext |
| `ACTIVE` | `ACCEPTED` | Invitee (existing account or new registration via link) | Conditional claim `WHERE token_hash = :h AND consumed_at IS NULL AND expires_at > now()`; email must match; creates `memberships` + scope access rows in one transaction |
| `ACTIVE` | `EXPIRED` | Time | `expires_at <= now()`; `410` on accept |
| `ACTIVE` | `CANCELLED` | Inviter | Sets `consumed_at`; `410` on accept |

No public endpoint allows a user to create a membership directly — acceptance of an `ACTIVE` invite is the only path.
