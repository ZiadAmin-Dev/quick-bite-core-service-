# Members & Access Control API (`/v1/invites`, `/v1/memberships`, `/v1/roles`, `/v1/permissions`)

RBAC: `user -> membership(tenant, role, scope) -> role -> permissions`; code checks **permission + scope + APPROVED tenant** (§2, ADR 0005). **No self-signup into a tenant.**

## Invites (`invites`, IAM-05)

| Method | Path | Auth / Permission | Body / Params | Success | Errors |
|---|---|---|---|---|---|
| `POST` | `/v1/invites` | `member:invite` + scope | `{ email, roleId, scopeType (TENANT/RESTAURANT/BRANCH), scopeIds?: uuid[] }` | `201 { inviteId, inviteUrl, expiresAt }` (token stored as `token_hash`, 72 h TTL) | `403 SCOPE_DENIED` (wider than inviter), `409` duplicate active membership, `400` |
| `GET` | `/v1/invites` | `member:invite` + scope | cursor pagination; filter by `status` | `200 { data: Invite[], meta }` | `403` |
| `GET` | `/v1/invites/{token}` | None | — | `200 { email, roleName, scopeType, tenantName, expiresAt }` (public invite preview) | `410 INVITE_EXPIRED`, `404` |
| `POST` | `/v1/invites/{token}/accept` | Bearer (or register via link) | — | `200 Membership` — atomic single-use claim (`consumed_at IS NULL AND expires_at > now()`) + `memberships` + explicit scope access rows + `audit_log` | `401` (if `userScope` requires user), `403` wrong email, `410` expired/used |
| `POST` | `/v1/invites/{token}/cancel` | `member:invite` + scope | — | `200 { ok: true }` | `403`, `410` |

**Scope rules:** `TENANT` → no access rows; `RESTAURANT` → `member_restaurant_accesses`; `BRANCH` → `member_branch_accesses`. Inviter cannot grant a role/scope wider than their own.

## Memberships (`memberships`, scope access tables)

| Method | Path | Auth / Permission | Purpose | Success | Errors |
|---|---|---|---|---|---|
| `GET` | `/v1/me/memberships` | Bearer | Active memberships + role + permissions + scope ids | `200 { memberships: MembershipRecord[] }` | `401` |
| `GET` | `/v1/tenants/{tenantId}/memberships` | `member:read` + tenant scope | Cursor-paginated members of a tenant | `200 { data, meta }` | `403`, `404` |
| `PATCH` | `/v1/memberships/{id}` | `member:invite` + scope | Change role/scope within inviter's own | `200 Membership` | `403`, `409` |
| `POST` | `/v1/memberships/{id}/revoke` | `member:revoke` + scope | Sets `status = REVOKED`, `revoked_at`, invalidates refresh tokens immediately (IAM-05) | `200 { ok: true }` | `403`, `404` |

## Roles & permissions (reference data)

| Method | Path | Auth / Permission | Purpose |
|---|---|---|---|
| `GET` | `/v1/roles` | Bearer (or `role:read`) | List seeded roles (`owner`, `restaurant_manager`, `branch_manager`, `staff`, `admin`) with `scopeLevel` |
| `GET` | `/v1/roles/{id}/permissions` | `role:read` | Permissions (`resource:action`) for a role |
| `GET` | `/v1/permissions` | `role:read` | Permission catalog (`resource`, `action`) |

Role/permission mutations are **admin-only** and seed-managed; clients never send `role` or `permissions` in registration bodies.
