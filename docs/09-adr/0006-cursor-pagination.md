# ADR 0006 — Cursor pagination

## Context
Catalog listings, user lists and audit logs grow without bound. §12.2 requires cursor (keyset) pagination for feeds and logs, with offset only for small admin tables. §23 lab 10 measures offset degradation at scale.

## Options
- **Offset pagination** (`LIMIT`/`OFFSET`) — simple, random page access, but degrades linearly and shifts rows under concurrent writes.
- **Cursor (keyset) pagination** on `(created_at, id)` opaque-encoded — stable, index-friendly, constant-time per page.

## Decision
Cursor pagination on `(created_at DESC, id DESC)`, cursor encoded opaquely, fetching `LIMIT 21` (20 + 1 to detect a next page). Example for branch menu products:

```sql
SELECT * FROM catalog.products
WHERE category_id = :c AND (created_at, id) < (:createdAt, :id)
ORDER BY created_at DESC, id DESC
LIMIT 21;
```

Supported by `products_category_idx (category_id, created_at DESC, id DESC)` (see `06-erd/erd.md`). Offset is allowed only for small admin tables.

## Consequences
- No page-number jumps; clients follow `nextCursor`.
- A composite index matching the sort order is mandatory — record the reason for each such index.
- Lab 10 seeds millions of rows and compares plans for offset vs cursor, recording the numbers.

## Revisit when
Admin UI genuinely needs random page jumps, or a different sort order requires additional composite indexes.
