# Auth & Password Reset API (`/v1/auth`, `/v1/me`)

Stateless JWT access token (~15 min) + rotating refresh token with reuse detection; no server-side sessions (ADR 0004).

| Method | Path | Auth | Body / Params | Success | Errors |
|---|---|---|---|---|---|
| `POST` | `/v1/auth/register` | None | `RegisterRequestDto { name, email, phone?, password }` | `201` `PublicUser { id, name, email, phone, status }` | `400 VALIDATION_ERROR` (multi-field), `409 EMAIL_ALREADY_REGISTERED` |
| `POST` | `/v1/auth/login` | None | `LoginRequestDto { email, password }` | `200 { user, tokens: { accessToken, refreshToken, expiresIn } }` | `400`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED` |
| `POST` | `/v1/auth/refresh` | None | `{ refreshToken }` | `200 TokenPair` (rotated) | `401 REFRESH_TOKEN_REUSE` (revokes whole token family) |
| `POST` | `/v1/auth/logout` | None | `{ refreshToken, allDevices? }` | `200 { ok: true }` | — |
| `GET` | `/v1/auth/me` | Bearer | — | `200 { userId }` (extended with profile + memberships in later slice) | `401 UNAUTHENTICATED`, `401 INVALID_ACCESS_TOKEN` |
| `POST` | `/v1/auth/password-reset/request` | None | `{ email }` | `200 { ok: true }` (always, no email enumeration) | `429 RATE_LIMITED` |
| `POST` | `/v1/auth/password-reset/confirm` | None | `{ email, otp (6 digits), newPassword }` | `200 { ok: true }` (updates Argon2id hash, revokes all refresh tokens, writes `audit_log`) | `400 INVALID_RESET_OTP`, `400 VALIDATION_ERROR` |
| `POST` | `/v1/auth/verify-email` | Bearer | `{ token }` | `200 { ok: true }` | `400 INVALID_TOKEN` |

**Password reset rules (IAM-03, `password_resets`):** single-use OTP stored only as keyed `otp_hash`, 5-min `expires_at`, `consumed_at` conditional claim (`WHERE consumed_at IS NULL AND expires_at > now()`), rate limited per email/IP in Redis.

**Onboarding flow (§8.1):** owner self-registers here → submits tenant application at `POST /v1/tenants` (`PENDING`) → can log in to read status but all owner actions return `403 TENANT_PENDING_APPROVAL` until Platform Admin approves. Staff/managers **cannot** self-register into a tenant; they accept an invite (`members-and-access.md`).
