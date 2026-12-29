# ADR 0004 — Authentication

## Context
§3.1 requires register/login by phone OTP or email+password, short access tokens, rotating refresh tokens, logout from one or all devices, password reset and verification; MFA for owners/admins is P2. This service needs a working auth and RBAC foundation for customers, admins, restaurant members and branch members.

## Options
- **Server-side sessions in Redis** — simple revocation, but stateful and less natural for service-to-service calls.
- **Bearer tokens in JSON body** — simple for APIs, no CSRF, but web clients must store the long-lived refresh token somewhere JS can reach it.
- **Option C — both access and refresh tokens in HttpOnly cookies + CSRF protection** *(chosen)* — XSS cannot read either token; requires CSRF defence on state-changing routes; cookies are attached automatically to same-site requests.
- **Phone OTP first** — closer to target markets, but requires an SMS provider before the first demo.

## Decision
Email + password for the first slice (Argon2id hashing per §13, phone OTP deferred), **stateless short-lived JWT access token (~15 min) + rotating refresh token with reuse detection** and one/all-device logout.

**Token transport (Option C):** both tokens are issued via `Set-Cookie` on login/refresh, never in the JSON response body:
- `__Host-access` — `HttpOnly`, `Secure` (off on `localhost` HTTP), `SameSite=Lax`, `Path=/`, `Max-Age` = access TTL (~15 min)
- `__Host-refresh` — `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age` = refresh TTL (~30 days)
- `cookieParser()` is already installed in `src/app.ts`. Every state-changing route (`POST`/`PUT`/`PATCH`/`DELETE`) must enforce **CSRF protection** (`Origin`/`Referer` check or CSRF token) in addition to `SameSite=Lax`. Non-browser clients may additionally be supported via `Authorization: Bearer` on the same guards.
- **No `access_tokens` table:** access tokens stay stateless JWTs (verified by signature, ≤ 15 min revocation window). **Refresh token state is still required** in `identity.refresh_tokens` (Postgres) for rotation, `token_family_id`, reuse detection, logout one/all devices and immediate revocation (IAM-02, IAM-05). Token hashes only — never plaintext. Redis holds OTP/rate-limit counters and cache (§9.7).

**Phone identity:** `users.phone` is **unique** (nullable, E.164 normalized like `+2010...`, `+9665...`, `+9715...`; PostgreSQL `UNIQUE` permits multiple `NULL`s for email-only accounts) so phone OTP/recovery always maps to exactly one account.

**Password reset (IAM-03):** `identity.password_resets` stores `id` (UUIDv7), `user_id`, `otp_hash` (keyed hash with server-side secret, never plaintext), `expires_at` (5 min), `created_at` and `consumed_at`. Single-use conditional claim prevents concurrent/replay use; consuming a reset updates `users.password_hash`, revokes all refresh tokens (clears refresh cookies) and writes `audit_log` in one transaction. MFA (IAM-06) and social login (IAM-08) deferred per priority tags.

## Consequences
- Browser clients cannot read tokens from JS (XSS protection), but every mutating request needs CSRF validation; cross-site frontend deployments require `SameSite=None; Secure` plus CSRF tokens.
- Every request carries a correlation ID and an authenticated principal with memberships; authorization uses permission + scope, never role names (§2).
- Rotation requires atomic handling on concurrent refresh calls and stored `revoked_at` / `token_family_id` state.
- Phone OTP adds an SMS provider + abuse controls when enabled.

## Revisit when
Phone OTP / MFA is implemented (IAM-01 full, IAM-06), service-to-service auth (mTLS) is introduced, or non-browser clients require a Bearer-only flow.
