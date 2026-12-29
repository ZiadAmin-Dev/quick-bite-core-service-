# Catalog API (`/v1/menus`, `/v1/product-categories`, `/v1/products`, branch details)

`catalog` schema: `menus`, `product_categories`, `products`, `product_branch_details` (CAT-01/03).

## Menus (`menus`)

| Method | Path | Auth / Permission | Body / Params | Success |
|---|---|---|---|---|
| `GET` | `/v1/menus` | `menu:read` + scope | `restaurantId`, cursor pagination | `200 { data: Menu[], meta }` |
| `POST` | `/v1/menus` | `menu:write` + scope | `{ restaurantId, nameAr, nameEn, isActive? }` | `201 Menu` |
| `PATCH` | `/v1/menus/{id}` | `menu:write` + scope | `{ nameAr?, nameEn?, isActive? }` | `200 Menu` |
| `DELETE` | `/v1/menus/{id}` | `menu:write` + scope | — | `204` |

## Product categories (`product_categories`)

| Method | Path | Auth / Permission | Body / Params | Success |
|---|---|---|---|---|
| `GET` | `/v1/product-categories` | `menu:read` + scope | `menuId?`, `restaurantId?`, cursor pagination | `200 { data: Category[], meta }` |
| `POST` | `/v1/product-categories` | `menu:write` + scope | `{ restaurantId, menuId, nameAr, nameEn }` | `201 Category` |
| `PATCH` | `/v1/product-categories/{id}` | `menu:write` + scope | `{ nameAr?, nameEn? }` | `200 Category` |
| `DELETE` | `/v1/product-categories/{id}` | `menu:write` + scope | — | `204` |

## Products (`products`)

| Method | Path | Auth / Permission | Body / Params | Success | Notes |
|---|---|---|---|---|---|
| `GET` | `/v1/products` | `menu:read` + scope | `categoryId?`, `restaurantId?`, cursor pagination (`sortBy` ∈ `createdAt,nameEn,basePriceMinor`) | `200 { data: Product[], meta }` | — |
| `POST` | `/v1/products` | `menu:write` + scope | `{ restaurantId, categoryId, nameAr, nameEn, descriptionAr?, descriptionEn?, imageUrl?, basePriceMinor (bigint), currency }` | `201 Product` | Money = integer minor units; audit price change |
| `GET` | `/v1/products/{id}` | `menu:read` + scope | — | `200 Product` | — |
| `PATCH` | `/v1/products/{id}` | `menu:write` + scope | partial fields + `version` | `200 Product` | Optimistic `WHERE id = :id AND version = :version` → `409`; audit price history |
| `DELETE` | `/v1/products/{id}` | `menu:write` + scope | — | `204` | — |

## Per-branch product details (`product_branch_details`)

Unique `(branch_id, product_id)`: each branch may have a **different price, availability and (P3) stock** for the same product.

| Method | Path | Auth / Permission | Body / Params | Success | Notes |
|---|---|---|---|---|---|
| `GET` | `/v1/branches/{branchId}/product-details` | `menu:read` + scope | cursor pagination | `200 { data: ProductBranchDetail[], meta }` | — |
| `PUT` | `/v1/branches/{branchId}/products/{productId}/details` | `menu:write` + scope | `{ priceMinor, isAvailable?, stock? }` | `200 ProductBranchDetail` | Upsert by unique `(branch_id, product_id)`; audit price change; emits `ItemAvailabilityChanged` later |
| `PATCH` | `/v1/branches/{branchId}/products/{productId}/availability` | `item:availability` + branch scope | `{ isAvailable }` | `200 ProductBranchDetail` | Conditional update with expected `is_available`/`version` → `409` on conflict; emits `ItemAvailabilityChanged` |

`ProductBranchDetail`: `{ id, branchId, productId, priceMinor, isAvailable, stock, version, createdAt, updatedAt }`.

## Public menu browse (Guest / Customer)

| Method | Path | Auth | Params | Success | Notes |
|---|---|---|---|---|---|
| `GET` | `/v1/branches/{id}/menu` | None (or Bearer) | `lang=ar\|en` (default `en`), `limit`, `cursor` | `200 { data: { categories: Category[], products: Product[], details: ProductBranchDetail[] }, meta }` | `@Cacheable({ ttlSeconds: 600 })` with `X-Cache` header; branch must be `OPEN`; only `is_available = true` rows; per-branch `price_minor` overrides `base_price_minor` |

**Service-to-service (not REST):** `ordering` calls gRPC `Catalog.GetBranch` and `Catalog.QuoteCart` (contracts in [`../grpc/`](../grpc/)) to validate branch status/zone and get authoritative per-branch prices. `quick-bite-core-service` never creates or stores carts/orders.
