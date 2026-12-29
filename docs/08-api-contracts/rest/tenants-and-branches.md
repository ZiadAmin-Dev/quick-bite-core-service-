# Tenants, Restaurants & Branches API

`tenancy` schema: `tenants`, `restaurants`, `branches`, `branch_hours`, `delivery_zones` (TEN-01/02/03, ADM-01).

## Tenant application & admin approval (`tenants`)

| Method | Path | Auth / Permission | Body / Params | Success | Errors |
|---|---|---|---|---|---|
| `POST` | `/v1/tenants` | Bearer (owner applicant) | `{ name, countryCode, restaurantNameAr, restaurantNameEn }` → creates `tenants.status = PENDING` + `restaurants` application; **no owner membership active yet** | `201 { tenantId, restaurantId, status: 'PENDING' }` | `400`, `401`, `409` |
| `GET` | `/v1/tenants/{id}` | Bearer + `tenant:read` + scope | — | `200 Tenant` (approval gate: `403 TENANT_PENDING_APPROVAL` / `TENANT_SUSPENDED` on all tenant actions) | `403`, `404` |
| `PATCH` | `/v1/tenants/{id}` | `tenant:write` (tenant scope) | `{ name? }` | `200 Tenant` | `403` |
| `POST` | `/v1/admin/tenants/{id}/approve` | Admin `tenant:approve` | — | `200 Tenant` → `APPROVED`, activates owner membership, emits `TenantApproved` | `409` if not `PENDING` |
| `POST` | `/v1/admin/tenants/{id}/reject` | Admin `tenant:approve` | `{ reason }` | `200 Tenant` → `REJECTED` (applicant may reapply) | `409`, `400` |
| `POST` | `/v1/admin/tenants/{id}/suspend` | Admin `tenant:suspend` | `{ reason }` | `200 Tenant` → `SUSPENDED` (all tenant actions immediately `403`) | `400` |
| `POST` | `/v1/admin/tenants/{id}/reinstate` | Admin `tenant:suspend` | — | `200 Tenant` → `APPROVED` | `409` |
| `GET` | `/v1/admin/tenants` | Admin `tenant:read` | cursor pagination + status/country filters | `200 { data, meta }` | `403` |

## Restaurants (brands, `restaurants`)

| Method | Path | Auth / Permission | Body / Params | Success |
|---|---|---|---|---|
| `GET` | `/v1/restaurants` | Bearer + `restaurant:read` + scope | cursor pagination (`limit`, `cursor`, `sortBy` ∈ `createdAt,nameEn`, `sortOrder`) | `200 { data: Restaurant[], meta }` |
| `POST` | `/v1/restaurants` | `restaurant:write` (tenant scope) | `{ nameAr, nameEn, primaryCountry, logoUrl? }` | `201 Restaurant` |
| `GET` | `/v1/restaurants/{id}` | `restaurant:read` + scope | — | `200 Restaurant` |
| `PATCH` | `/v1/restaurants/{id}` | `restaurant:write` + scope | partial `{ nameAr?, nameEn?, logoUrl? }` | `200 Restaurant` |

`Restaurant`: `{ id, tenantId, countryCode, nameAr, nameEn, status, logoUrl, primaryCountry, createdAt, updatedAt }`.

## Branches (`branches`, `branch_hours`, `delivery_zones`)

| Method | Path | Auth / Permission | Body / Params | Success | Notes |
|---|---|---|---|---|---|
| `GET` | `/v1/branches` | `branch:read` + scope | `restaurantId?`, cursor pagination | `200 { data: Branch[], meta }` | — |
| `POST` | `/v1/branches` | `branch:write` + scope | `{ restaurantId, timeZone (IANA), label, addressText, city, lat?, lng?, deliveryRadius?, currency, opensAt?, closesAt? }` | `201 Branch` (`status = DRAFT`) | Conditional PostGIS `location`; `version = 1` |
| `GET` | `/v1/branches/{id}` | `branch:read` + scope | — | `200 Branch` | `@Cacheable` (tenant-scoped) |
| `PATCH` | `/v1/branches/{id}` | `branch:write` + scope | partial branch fields + `version` | `200 Branch` | Optimistic `WHERE id = :id AND version = :version` → `409` |
| `POST` | `/v1/branches/{id}/open` | `branch:write` + scope | — | `200 Branch` (`OPEN`, `accept_orders = true`) | state machine §7 |
| `POST` | `/v1/branches/{id}/pause` | `branch:write` + scope | — | `200 Branch` (`PAUSED`, busy mode) | emits `BranchStatusChanged` later |
| `POST` | `/v1/branches/{id}/close` | `branch:write` + scope | — | `200 Branch` (`CLOSED`) | — |
| `GET` | `/v1/branches/{id}/hours` | `branch:read` + scope | — | `200 BranchHour[]` | weekly / Ramadan / holiday overrides |
| `PUT` | `/v1/branches/{id}/hours` | `branch:write` + scope | `{ hours: [{ dayOfWeek, opensAt, closesAt, scheduleType, effectiveDate? }] }` | `200 BranchHour[]` | replaces schedule for type |
| `GET` | `/v1/branches/{id}/delivery-zones` | `branch:read` + scope | — | `200 DeliveryZone[]` | — |
| `POST` | `/v1/branches/{id}/delivery-zones` | `branch:write` + scope | `{ zoneType (RADIUS/POLYGON), radiusMeters?, polygon? }` | `201 DeliveryZone` | `Catalog.GetBranch` (gRPC) consumes zone data |

**Public browse:** `GET /v1/branches/{id}/menu` is defined in [`catalog.md`](catalog.md) (guest/customer accessible).
