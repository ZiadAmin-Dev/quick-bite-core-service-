# Admin & Audit API (`/v1/admin/*`)

Platform Admin endpoints (ADM-01, ADM-02). Separate from tenant-scoped endpoints; admin authorization uses permission strings, never a `system_role` shortcut.

| Method | Path | Permission | Body / Params | Success | Notes |
|---|---|---|---|---|---|
| `GET` | `/v1/admin/tenants` | `tenant:read` | status/country filters, cursor pagination | `200 { data: Tenant[], meta }` | see `tenants-and-branches.md` |
| `POST` | `/v1/admin/tenants/{id}/approve` | `tenant:approve` | — | `200 Tenant` | activates owner membership |
| `POST` | `/v1/admin/tenants/{id}/reject` | `tenant:approve` | `{ reason }` | `200 Tenant` | reason required |
| `POST` | `/v1/admin/tenants/{id}/suspend` | `tenant:suspend` | `{ reason }` | `200 Tenant` | immediate block |
| `POST` | `/v1/admin/tenants/{id}/reinstate` | `tenant:suspend` | — | `200 Tenant` | — |
| `GET` | `/v1/admin/audit-log` | `audit:read` | `tenantId?`, `actorId?`, `action?`, `from?`, `to?`, cursor pagination (`sortBy = occurredAt`) | `200 { data: AuditEntry[], meta }` | `identity.audit_log` is append-only; entry written in same transaction as sensitive action |
| `GET` | `/v1/admin/cities` | `city:read` | `countryCode?` | `200 { data: City[], meta }` | country configuration reference |
| `POST` | `/v1/admin/cities` | `city:write` | `{ countryCode, nameAr, nameEn }` | `201 City` | — |
| `GET` | `/v1/admin/cuisines` | `cuisine:read` | cursor pagination | `200 { data: Cuisine[], meta }` | reference data |
| `POST` | `/v1/admin/cuisines` | `cuisine:write` | `{ nameAr, nameEn }` | `201 Cuisine` | — |

`AuditEntry`: `{ id, actorId, tenantId, action, targetType, targetId, before, after, occurredAt }`.
