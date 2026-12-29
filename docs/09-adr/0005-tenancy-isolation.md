# ADR 0005 — Tenancy isolation

## Context
A tenant is one restaurant organization owning brands and branches. §13 identifies **broken object level authorization (BOLA)** as the biggest risk: tenant A must never read or mutate tenant B's users, members, restaurants, branches or products. Tenant data carries `tenant_id` and `country_code` (§9.1).

## Options
- **Application-only checks** (`WHERE tenant_id = :effectiveTenantId` from the authenticated membership) — simple, but one missed predicate leaks data.
- **Application checks + PostgreSQL Row Level Security (RLS) as a second wall** — defence in depth; `SET LOCAL` the tenant inside each transaction, connect as a non-owner role (§9.6).
- **Separate database/schema per tenant** — strongest isolation, but far too heavy for thousands of restaurants.

## Decision
Effective `tenant_id` and `scope` come **only** from the authenticated `membership` (never from the request body), and that membership is created only by accepting a single-use invite (no self-signup into a tenant). Every query is scoped by `tenant_id` in the repository layer, permission checks verify action, resource scope **and** that the tenant is `APPROVED` (approval gate on every request), and automated BOLA/tenant-isolation tests cover **every endpoint** (§13). RLS with `SET LOCAL` is added as the second wall before production hardening (§9.6). Audit sensitive actions in `audit_log` (§15).

## Consequences
- All repositories must accept an explicit scope context; hidden global queries are forbidden and caught by tests.
- Non-owner DB role and `SET LOCAL` add connection/transaction discipline; read replicas must enforce RLS too.
- Customer identity is separate per country in v1 (§25 open decision 6); `country_code` is stored everywhere for per-country cells (§19).

## Revisit when
RLS is enabled, multi-region cells are stood up, or cross-tenant reporting requires an explicit anonymized path.
