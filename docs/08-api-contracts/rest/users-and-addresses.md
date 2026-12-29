# Users & Customer Addresses API (`/v1/users`, `/v1/customer-addresses`)

Owned by `identity` schema: `users`, `customer_addresses` (IAM-04, IAM-07).

## Users

| Method | Path | Auth | Purpose | Success | Errors |
|---|---|---|---|---|---|
| `GET` | `/v1/me` | Bearer | Current user profile | `200 PublicUser` | `401` |
| `PATCH` | `/v1/me` | Bearer | Update `name`, `phone` | `200 PublicUser` | `400`, `401` |
| `GET` | `/v1/users` | Admin (`user:read`) | Cursor-paginated user list (`limit`, `cursor`, `sortBy` ∈ `createdAt,name,email`, `sortOrder`) | `200 { data: PublicUser[], meta }` | `403`, `400` |
| `GET` | `/v1/users/{id}` | Admin or self (`user:read`) | User by id | `200 PublicUser` | `403`, `404` |
| `DELETE` | `/v1/me` | Bearer | Account deletion (IAM-07, P2) | `204` | `401` |
| `GET` | `/v1/me/export` | Bearer | Data export (IAM-07, P2) | `200` export payload | `401` |

## Customer addresses (`customer_addresses`)

All endpoints require Bearer auth and act **only** on the authenticated user's rows (BOLA: accessing another user's address → `404`/`403`).

| Method | Path | Body / Params | Success | Rules |
|---|---|---|---|---|
| `GET` | `/v1/customer-addresses` | `limit`, `cursor`, `sortBy` | `200 { data: Address[], meta }` | Own addresses only |
| `POST` | `/v1/customer-addresses` | `{ label, type (HOME/WORK/OTHER), countryCode, city, street, building?, apartmentNumber?, lat?, lng?, isDefault? }` | `201 Address` | First address becomes default; `isDefault` clears previous default in one transaction (unique partial index) |
| `GET` | `/v1/customer-addresses/{id}` | — | `200 Address` | Own only |
| `PATCH` | `/v1/customer-addresses/{id}` | partial address fields | `200 Address` | Own only |
| `DELETE` | `/v1/customer-addresses/{id}` | — | `204` | Own only |
| `POST` | `/v1/customer-addresses/{id}/default` | — | `200 Address` | Sets `is_default = true`, clears previous default atomically |

`Address` response: `{ id, label, type, countryCode, city, street, building, apartmentNumber, lat, lng, isDefault, createdAt, updatedAt }`.
