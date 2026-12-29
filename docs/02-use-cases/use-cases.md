# Use Cases — `quick-bite-core-service`

Status: drafted · Source: [`../../food-delivery-platform-blueprint.md`](../../food-delivery-platform-blueprint.md) (§2–4, §8.1, §12)

**Boundary:** only customers, users, admins, restaurant/branch members, restaurants, branches, menus, products, product categories and per-branch product prices/availability. **No cart or order use cases belong here** — see the `ordering` service.

Conventions: `/v1/` prefix, Problem Details (RFC 9457) errors, `X-Correlation-ID`, permission + scope checks, DTO validation that rejects unknown fields.

---

## UC-01 — Register and log in (Customer / Owner applicant / Invitee)

**Actor:** Guest → any user · **Permissions:** none

1. Register with name, email + password (Argon2id hash) and optional phone (unique, E.164) → creates a plain `users` row with **no tenant membership** (or an invited account via UC-04).
2. Log in → `Set-Cookie` issues `__Host-access` (stateless JWT ~15 min) and `__Host-refresh` (rotating refresh token, state in `identity.refresh_tokens`) as `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies; if the user has multiple memberships, the response includes available tenants so the client selects the active context.
3. Refresh (cookie + CSRF check) rotates the refresh token and issues a new cookie pair; reuse of an old refresh token revokes the whole token family (reuse detection) and clears cookies.
4. Logout from one device or all devices (cookie + CSRF check) → revokes refresh token(s) in `identity.refresh_tokens` and expires both cookies.

**Failures:** invalid credentials → `401`; reused refresh token → `401` + family revocation; rate-limited login → `429`; duplicate email or phone → `409`; missing/invalid CSRF on state-changing requests → `403 CSRF_INVALID`.

---

## UC-01b — Restaurant Owner first-time onboarding (approval gate)

**Actor:** Restaurant Owner applicant · **Permissions:** none until approved

1. After registering (UC-01), applicant submits a restaurant application: tenant details, country, restaurant (brand) name, documents → `tenants.status = PENDING`, owner membership **inactive/not granted**.
2. Applicant can log in and call `GET /v1/me` to see `PENDING` status, but **every owner action** (`restaurant:write`, `branch:write`, `menu:write`, `member:invite`) is denied with `403 TENANT_PENDING_APPROVAL` (checked on every request, not only at login).
3. Platform Admin reviews (UC-02). On `APPROVED`, the tenant-scoped owner membership (`scope_level = TENANT`) is activated and `TenantApproved` is emitted; owner now creates restaurants, branches, menus and invites staff.
4. On `REJECTED`, applicant may edit and reapply; on `SUSPENDED`, all tenant actions immediately return `403 TENANT_SUSPENDED`.

---

## UC-02 — Platform Admin approves or rejects a tenant application

**Actor:** Platform Admin · **Permissions:** `tenant:approve`, `tenant:suspend`

1. Restaurant applies with business details and verification documents (private object storage later); initial status `PENDING`.
2. Admin reviews and approves (`APPROVED`) or rejects (`REJECTED`) with a reason.
3. Admin can suspend an active tenant (`SUSPENDED`); suspension immediately blocks that tenant's access.
4. Write `audit_log` and publish `TenantApproved` (Phase 3–4).

**Failures:** approving a non-`PENDING` tenant → `409`; non-admin → `403`.

---

## UC-03 — Owner/Manager creates a restaurant and branch

**Actor:** Restaurant Owner or Restaurant Manager · **Permissions:** `restaurant:write`, `branch:write` + scope

1. Owner creates a restaurant (brand) inside their tenant with Arabic and English names.
2. Owner/Manager creates a branch with address, IANA time zone (`Africa/Cairo`), location, delivery zone (radius), opening hours and `is_open`.
3. Audit sensitive changes; publish `BranchStatusChanged` (Phase 3–4).

**Failures:** missing permission or branch outside assigned restaurants → `403`; invalid time zone / negative radius → `400`; duplicate branch name in tenant → `409`.

---

## UC-04 — Invite and accept restaurant/branch members, revoke access

**Actor:** Owner (whole tenant), Restaurant Manager (assigned restaurants), Branch Manager (own branch) → Guest or existing user · **Permissions:** `member:invite`, `member:revoke`

**Rule: no self-signup into a tenant.** A person becomes a member only by accepting an invite.

1. Inviter creates an invite: `email`, `role_id` (`restaurant_manager`, `branch_manager`, `staff`, or another authorized role), scope (assigned restaurants or branches), expiry (e.g. 72 h), single-use token stored as `token_hash` in `invites`, `invited_by`.
2. **Case A — invitee already has an account (e.g. a customer):** logs in (UC-01) → `POST /v1/invites/{token}/accept` → in one transaction: claim `invites` (`consumed_at IS NULL AND expires_at > now()`), verify email matches, create `memberships(tenant, role)` + explicit rows in `member_restaurant_accesses` / `member_branch_accesses` (none for whole-tenant scope), write `audit_log`.
3. **Case B — invitee has no account:** opens invite link → registers with that email + password (UC-01) → same acceptance transaction creates the membership and scope rows.
4. **Revocation:** inviter calls revoke → `memberships.status = REVOKED`, `revoked_at = now()`, refresh tokens invalidated → permissions gone immediately on the next request (IAM-05). Re-inviting creates a fresh membership/invite.
5. **Scope constraint:** inviter can grant only a role and scope within their own (a Branch Manager cannot invite a Restaurant Manager or another branch). Platform Admin is never created via a public invite.

**Failures:** inviter grants role/scope wider than own → `403`; expired/used invite → `410`; wrong email → `403`; duplicate active membership → `409`.

---

## UC-05 — Create menus, categories, products and per-branch prices

**Actor:** Owner or Restaurant Manager · **Permissions:** `menu:write`

1. Create a menu (e.g. default, breakfast), a category and a product with Arabic and English names/descriptions.
2. Set a base price in integer minor units; set **per-branch price and availability** via `product_branch_details` (unique `(branch_id, product_id)`; `stock` is a nullable P3 placeholder).
3. Audit price changes (price history later); publish `MenuUpdated` (Phase 3–4).

**Failures:** duplicate product/category name in scope → `409`; negative or non-integer price → `400`; branch outside scope → `403`.

---

## UC-06 — Toggle item availability ("sold out")

**Actor:** Owner, Restaurant Manager, Branch Manager, Staff (assigned branch) · **Permissions:** `item:availability`

1. Actor toggles `product_branch_details.is_available` for a product in their branch.
2. Conditional update with `WHERE branch_id = :b AND product_id = :p AND is_available = :expected` (or optimistic version) prevents lost updates.
3. Publish `ItemAvailabilityChanged` (Phase 3–4) so `ordering` / caches see the change.

**Failures:** concurrent conflicting toggle → `409` with current state; cross-branch toggle → `403`.

---

## UC-07 — Customer profile, addresses and menu browsing

**Actor:** Customer / Guest

1. Customer updates profile and manages multiple `customer_addresses` (label, type, country, city, street, building, apartment number, lat/lng, one `is_default` per user).
2. Guest or customer calls `GET /v1/branches/{id}/menu` → returns categories, products, per-branch prices and availability in `ar` or `en` (cursor-paginated for large menus).

**Failures:** accessing another user's address → `403`/`404`; branch not approved or paused → menu hidden or marked unavailable.

---

## UC-08 — Read-only catalog API for `ordering` (service-to-service)

**Actor:** `ordering` service (gRPC client) · **Contracts:** `Catalog.GetBranch`, `Catalog.QuoteCart`

1. `ordering` calls `Catalog.GetBranch(branchId)` to check branch status, zone and hours.
2. `ordering` calls `Catalog.QuoteCart(items)` → `quick-bite-core-service` resolves per-branch prices and availability and returns validated line prices (integer minor units).
3. **Core service never creates, stores or mutates a cart or order.** It only returns catalog facts; `ordering` owns the checkout and state machine.

**Failures:** unavailable item or branch paused → field-level error returned to `ordering`; deadline exceeded → `DEADLINE_EXCEEDED` (§7.4, §12.5).

---

## UC-09 — Password reset (IAM-03)

**Actor:** Guest / registered user · **Table:** `identity.password_resets` · **Permissions:** none

1. User requests a reset by email → generate a short-lived OTP (5 min), store only `otp_hash` (keyed hash with a server-side secret, never plaintext) in `password_resets` with `expires_at`, `created_at`, `consumed_at = NULL`; send the OTP by email.
2. Rate limit requests per email and IP in Redis (`otp:{email}`, `ratelimit:{scope}:{id}`); attempt count and expiry enforced in Redis and in the DB row.
3. User submits email + OTP + new password. In one transaction, atomically claim the unconsumed, unexpired row (`WHERE user_id = :u AND consumed_at IS NULL AND expires_at > now()`), verify `otp_hash` in constant time, set `consumed_at = now()`, update `users.password_hash` (Argon2id), revoke all refresh tokens (all-device logout), and write `audit_log`.
4. Return `200`; user logs in with the new password.

**Failures:** wrong/expired/already-consumed OTP → `400`/`401` without revealing which; too many requests → `429`; concurrent submissions of the same OTP → only one conditional claim succeeds, the other gets `409`/`401`.

---

## Login and sign-up case matrix (authoritative)

| Case | Behavior |
|---|---|
| Customer self-registers | Allowed → `users` row, no tenant membership |
| Owner self-registers | Allowed → `users` row + `PENDING` tenant application; login works, all owner actions `403 TENANT_PENDING_APPROVAL` until `APPROVED` |
| Staff / Branch Manager / Restaurant Manager self-registers claiming a restaurant | **Not allowed** — no endpoint; membership only via invite (UC-04) |
| Invitee already has an account | Login → accept invite → `memberships` + scope rows |
| Invitee has no account | Register via invite link (same email) → accept in one transaction → membership |
| Expired / used / wrong-email invite | `410` (expired/used), `403` (wrong email) |
| Login after tenant `REJECTED` | Plain user; may edit and reapply |
| Login after tenant `SUSPENDED` | Read status only; all tenant actions `403 TENANT_SUSPENDED` |
| Login after membership `REVOKED` | No permissions; refresh tokens invalidated |
| One user, multiple memberships | Login lists available tenants; active membership context chosen by the client and enforced in every permission + scope check |

Every permission check verifies **both** `(resource, action)` permission and resource scope **and** that the effective tenant is `APPROVED` (§2, ADR 0005).
