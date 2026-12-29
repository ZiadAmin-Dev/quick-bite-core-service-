# Auth & Password Reset API (`/v1/auth`, `/v1/me`)

Stateless JWT access token (~15 min) + rotating refresh token with reuse detection; no server-side sessions (ADR 0004). **Option C:** both tokens are transported in HttpOnly cookies (`Set-Cookie`), never in JSON response bodies.

## Cookie contract

| Cookie | Flags | Max-Age | Purpose |
|---|---|---|---|
| `__Host-access` | `HttpOnly`, `Secure`*, `SameSite=Lax`, `Path=/` | ~15 min (`ACCESS_EXPIRES_IN`) | Stateless JWT access token |
| `__Host-refresh` | `HttpOnly`, `Secure`*, `SameSite=Lax`, `Path=/` | ~30 days (`REFRESH_EXPIRES_IN`) | Rotating refresh token; state in `identity.refresh_tokens` |

\* `Secure` is enabled in production; omit only on `localhost` HTTP for local development. `__Host-` prefix forbids `Domain` and requires `Secure` + `Path=/` in production.

**CSRF:** cookies are attached automatically, so all state-changing endpoints (`POST`/`PUT`/`PATCH`/`DELETE`) require CSRF validation (`Origin`/`Referer` check or CSRF token) in addition to `SameSite=Lax`. Non-browser clients may additionally send `Authorization: Bearer <accessToken>`; cookie auth and Bearer auth share the same guard.

## Endpoints

| Method | Path | Auth / CSRF | Body / Params | Success | Errors |
|---|---|---|---|---|---|
| `POST` | `/v1/auth/register` | CSRF | `RegisterRequestDto { name, email, phone?, password }` | `201 PublicUser { id, name, email, phone, status }`; `phone` unique (nullable, E.164) | `400 VALIDATION_ERROR` (multi-field), `409 EMAIL_ALREADY_REGISTERED`, `409 PHONE_ALREADY_REGISTERED` |
| `POST` | `/v1/auth/login` | CSRF | `LoginRequestDto { email, password }` | `200 { user }` + `Set-Cookie: __Host-access, __Host-refresh` | `400`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED` |
| `POST` | `/v1/auth/refresh` | `__Host-refresh` cookie + CSRF | — | `200 { ok: true }` + rotated `Set-Cookie` pair (new `token_family_id` chain) | `401 REFRESH_TOKEN_REUSE` (revokes whole token family, clears cookies) |
| `POST` | `/v1/auth/logout` | `__Host-refresh` cookie + CSRF | `{ allDevices? }` | `200 { ok: true }` + expire both cookies (`Max-Age=0`) | — |
| `GET` | `/v1/auth/me` | `__Host-access` cookie or Bearer | — | `200 { userId }` (extended with profile + memberships in later slice) | `401 UNAUTHENTICATED`, `401 INVALID_ACCESS_TOKEN` |
| `POST` | `/v1/auth/password-reset/request` | CSRF | `{ email }` | `200 { ok: true }` (always, no email enumeration) | `429 RATE_LIMITED` |
| `POST` | `/v1/auth/password-reset/confirm` | CSRF | `{ email, otp (6 digits), newPassword }` | `200 { ok: true }` (updates Argon2id hash, revokes all refresh tokens, clears cookies, writes `audit_log`) | `400 INVALID_RESET_OTP`, `400 VALIDATION_ERROR` |
| `POST` | `/v1/auth/verify-email` | `__Host-access` cookie or Bearer + CSRF | `{ token }` | `200 { ok: true }` | `400 INVALID_TOKEN` |

**Password reset rules (IAM-03, `password_resets`):** single-use OTP stored only as keyed `otp_hash`, 5-min `expires_at`, `consumed_at` conditional claim (`WHERE consumed_at IS NULL AND expires_at > now()`), rate limited per email/IP in Redis.

**Onboarding flow (§8.1):** owner self-registers here → submits tenant application at `POST /v1/tenants` (`PENDING`) → can log in to read status but all owner actions return `403 TENANT_PENDING_APPROVAL` until Platform Admin approves. Staff/managers **cannot** self-register into a tenant; they accept an invite (`members-and-access.md`).
