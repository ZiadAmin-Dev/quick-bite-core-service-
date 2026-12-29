# Health API

Implemented in `src/app/health/health.controller.ts` (blueprint §14: liveness and readiness are different).

| Method | Path | Auth | Purpose | Response |
|---|---|---|---|---|
| `GET` | `/v1/health` | None | Liveness (process is up, no DB/Redis calls) | `{ "success": true, "data": { "status": "ok" } }` |
| `GET` | `/v1/health/live` | None | Alias for liveness | same |
| `GET` | `/v1/health/db` | None | Postgres only (`pingDb` → `SELECT 1`) | `{ "success": true, "data": { "status": "ok", "db": "ok" } }` |
| `GET` | `/v1/health/redis` | None | Redis only (`pingRedis` → `PING`) | `{ "success": true, "data": { "status": "ok", "redis": "ok" } }` |
| `GET` | `/v1/health/ready` | None | Combined readiness (`pingDb` + `pingRedis`) | `{ "success": true, "data": { "status": "ready", "db": "ok", "redis": "ok" } }` |

**Errors:** `503 DB_UNAVAILABLE` (db / ready), `503 CACHE_UNAVAILABLE` (redis / ready) — RFC 9457 Problem Details.
