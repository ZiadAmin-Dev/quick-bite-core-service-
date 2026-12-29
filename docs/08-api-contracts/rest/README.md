# REST API Contracts — `quick-bite-core-service`

`quick-bite-core-service` owns customers, users, admins, restaurant/branch members (RBAC), restaurants, branches, menus, products, product categories and per-branch product details. **No carts, orders, payments or deliveries.**

Contracts follow blueprint §12; derived from [`../../06-erd/database-schema.md`](../../06-erd/database-schema.md) and [`../../02-use-cases/use-cases.md`](../../02-use-cases/use-cases.md).

## Domain files

| Domain | File | Main resources |
|---|---|---|
| Health | [`health.md`](health.md) | `/v1/health`, `/v1/health/live`, `/v1/health/ready` |
| Auth & password reset | [`auth.md`](auth.md) | `/v1/auth/*`, `/v1/me` |
| Users & addresses | [`users-and-addresses.md`](users-and-addresses.md) | `/v1/users/*`, `/v1/customer-addresses/*` |
| Members & access | [`members-and-access.md`](members-and-access.md) | `/v1/invites/*`, `/v1/me/memberships`, `/v1/memberships/*`, `/v1/roles`, `/v1/permissions` |
| Tenants, restaurants, branches | [`tenants-and-branches.md`](tenants-and-branches.md) | `/v1/tenants/*`, `/v1/restaurants/*`, `/v1/branches/*`, `/v1/admin/tenants/*` |
| Catalog | [`catalog.md`](catalog.md) | `/v1/menus/*`, `/v1/product-categories/*`, `/v1/products/*`, `/v1/branches/{id}/products/{productId}/details`, public menu |
| Admin & audit | [`admin.md`](admin.md) | `/v1/admin/audit-log`, `/v1/admin/cities`, `/v1/admin/cuisines` |

## Global conventions

| Concern | Contract |
|---|---|
| Prefix / format | `/v1/`, REST/JSON over HTTPS, plural nouns |
| Success envelope | `{ "success": true, "data": <value>, "meta"?: <PaginationMeta> }` (`ResponseInterceptor`) |
| Error format | RFC 9457 Problem Details with `type`, `title`, `status`, `code`, `correlationId`; multi-field validation adds `errors: [{ field, message }]` (`AppValidationPipe` + `FieldValidationError`) |
| Request validation | DTOs at every boundary; `whitelist`, `forbidNonWhitelisted`, `transform`; unknown fields → `400 VALIDATION_ERROR`. **Never** accept `tenant_id`, role, permission or price from client |
| Pagination | Cursor keyset on `(created_at, id)`: `limit` (1–100, default 20), `cursor`, `sortBy` (whitelisted), `sortOrder`; `meta: { nextCursor, hasMore, count }` |
| Auth (Option C) | `__Host-access` + `__Host-refresh` HttpOnly, `Secure` (prod), `SameSite=Lax` cookies via `Set-Cookie` (ADR 0004); Bearer header also accepted for non-browser clients; **CSRF guard required on all state-changing routes**; `X-Correlation-ID` propagated |
| Authorization | `permission + resource scope + APPROVED tenant` on every scoped endpoint; role names never checked in code |
| Approval gate | `403 TENANT_PENDING_APPROVAL` / `403 TENANT_SUSPENDED` |
| Idempotency | `@Idempotent` on sensitive writes: `Idempotency-Key` header (UUID), `X-Idempotency: HIT/MISS`, `409 IDEMPOTENCY_IN_PROGRESS`, `422 IDEMPOTENCY_KEY_REUSED`, `503 IDEMPOTENCY_UNAVAILABLE` |
| Caching | `@Cacheable` on public reads: `X-Cache: HIT/MISS`, tenant/user-scoped keys, 404 negative cache |
| Money / time | Integer minor units + `currency` (`EGP`/`SAR`/`AED`); UTC timestamps; branch IANA `time_zone`; Arabic + English text |
| Headers / HTTP config | `X-Correlation-ID` generated or echoed on every response; `X-Tenant-ID` selects active membership when a user has multiple; `helmet` security headers; CORS from `env.cors.origins`; extended query parser; JSON body limit 10 MB |

## Status codes

`200` OK · `201` Created · `204` No Content · `400 VALIDATION_ERROR` · `401 UNAUTHENTICATED / INVALID_ACCESS_TOKEN / INVALID_CREDENTIALS` · `403 FORBIDDEN / PERMISSION_DENIED / SCOPE_DENIED / TENANT_PENDING_APPROVAL / TENANT_SUSPENDED / TENANT_MISMATCH / CSRF_INVALID` · `404 NOT_FOUND` · `409 CONFLICT / EMAIL_ALREADY_REGISTERED / PHONE_ALREADY_REGISTERED / IDEMPOTENCY_IN_PROGRESS` · `410 INVITE_EXPIRED` · `422 IDEMPOTENCY_KEY_REUSED` · `429 RATE_LIMITED` · `503 DB_UNAVAILABLE / CACHE_UNAVAILABLE / IDEMPOTENCY_UNAVAILABLE`
