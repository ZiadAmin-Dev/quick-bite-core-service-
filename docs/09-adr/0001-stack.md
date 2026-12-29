# ADR 0001 — Stack

## Context
The blueprint (§21) is stack neutral except Knex, which is Node.js only. Prior backend experience is with Node.js/TypeScript, Express, Knex, Postgres, Redis, RabbitMQ, Zod, class-validator and Vitest. The learning goal is **distributed architecture**, not learning a new language.

## Options
- **Node.js + TypeScript + NestJS + Knex** — architecture learning effort stays on the design; Knex supports migrations and explicit SQL needed for partitioning/locking experiments.
- **.NET (ASP.NET Core) + Dapper with SqlKata** — targets the .NET job market, but adds a language/runtime learning cost.
- **Spring Boot + jOOQ** — targets Java enterprise roles, same extra cost.

## Decision
Node.js + TypeScript + **NestJS**, with **Knex** for data access and migrations, PostgreSQL, Redis, Vitest, and strict TypeScript. Build one service in another stack later only if a comparison is wanted.

## Consequences
- Familiar runtime; NestJS modules/DI map cleanly onto the blueprint's module boundaries (§8.1, §16.2).
- Knex keeps SQL visible for `EXPLAIN (ANALYZE, BUFFERS)`, `FOR UPDATE SKIP LOCKED`, advisory locks and partitioned tables.
- NestJS adds framework concepts (decorators, providers) that must not leak into `domain/`.

## Revisit when
A service needs a fundamentally different runtime or performance profile (e.g. high-throughput location writes or analytics), or a deliberate cross-stack comparison exercise is scheduled.
