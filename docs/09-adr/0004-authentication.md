# ADR 0004 — Authentication

## Context
§3.1 requires register/login by phone OTP or email+password, short access tokens, rotating refresh tokens, logout from one or all devices, password reset and verification; MFA for owners/admins is P2. This service needs a working auth and RBAC foundation for customers, admins, restaurant members and branch members.

## Options
- **Server-side sessions in Redis** — simple revocation, but stateful and less natural for service-to-service calls.
- **Short-lived JWT access token (~15 min) + rotating refresh token with reuse detection** — stateless access checks, immediate revocation of a device via refresh rotation/deny list.
- **Phone OTP first** — closer to target markets, but requires an SMS provider before the first demo.

## Decision
Email + password for the first slice (Argon2id hashing per §13, phone OTP deferred), **stateless short-lived JWT access token (~15 min) + rotating refresh token** with reuse detection and one/all-device logout. No server-side sessions: Redis holds only refresh-token rotation state, the revocation/deny list and OTP rate-limit counters (§9.7); login attempts and OTP rate limited per phone/IP.

**Password reset (IAM-03):** `identity.password_resets` stores `id` (UUIDv7), `user_id`, `otp_hash` (keyed hash with server-side secret, never plaintext), `expires_at` (5 min), `created_at` and `consumed_at`. Single-use conditional claim prevents concurrent/replay use; consuming a reset updates `users.password_hash`, revokes all refresh tokens and writes `audit_log` in one transaction. MFA (IAM-06) and social login (IAM-08) deferred per priority tags.

## Consequences
- Every request carries a correlation ID and an authenticated principal with memberships; authorization uses permission + scope, never role names (§2).
- Token rotation requires atomic handling on concurrent refresh calls and a deny list for revoked refresh tokens.
- Phone OTP adds an SMS provider + abuse controls when enabled.

## Revisit when
Phone OTP / MFA is implemented (IAM-01 full, IAM-06), or service-to-service auth (mTLS) is introduced.
