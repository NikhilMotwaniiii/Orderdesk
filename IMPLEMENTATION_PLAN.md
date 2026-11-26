# Orderdesk implementation plan

## Scope and checkpoints

This is a local, credential-free hiring submission. Do not publish it. PostgreSQL owns orders, inventory, history, verification and idempotency. Redis owns only rate-limit counters. The default assignment mode never needs OTP, an address or evidence.

- [x] Inspect the empty workspace and read the supplied brief.
- [x] Establish architecture, data model, contracts and verification strategy.
- [x] Foundation: compatible pinned applications, migrations, DI, HTTP infrastructure, Compose definition.
- [x] Core: placement, catalogue, list/detail, state transitions, cancellation and audit.
- [x] Hardening: durable idempotency, row locks, versions, limits, constraints, real PostgreSQL tests.
- [x] Frontend: overview, order entry, search/filter, detail, inventory and recovery.
- [x] Enhanced: simulated verification, contact snapshots, reductions, evidence, delivered.
- [x] Local verification: unit/integration/concurrency, assignment/enhanced browser journeys, builds, lint, audit and 50-VU smoke.
- [x] Submission: screenshots, walkthrough, traceability, decisions and measured results.
- [ ] Environment follow-up: execute clean Docker startup and real Redis integration/limit tests.
- [ ] Capacity follow-up: execute the full 50–1,000-VU profile with real Redis and instrument PostgreSQL resources.
- [ ] Hosted follow-up: execute the supplied GitHub Actions workflow.

## Architecture

`apps/web` is a Next.js App Router console. Feature components use TanStack Query; form schemas use Zod and React Hook Form. A same-origin rewrite proxies `/api` to the Express API. `packages/contracts` contains transport types only.

`apps/api` is a modular monolith with decorated Inversify controllers, injected service interfaces and transaction-aware repositories. Modules are product, order, inventory, customer, verification, evidence, common and health. One Prisma client is shared per process. Services own transactions; repositories accept an explicit transaction client. Controllers validate class payloads and never access Prisma.

## Integrity design

Use PostgreSQL READ COMMITTED and explicit locks. A transaction takes a transaction-scoped advisory lock on the scoped idempotency key, compares the canonical request hash and replays a stored response if completed. Mutations lock the order row before checking status/version. Inventory rows are changed in sorted product UUID order, with conditional atomic decrements. All movements, histories and idempotency outcomes commit with the business change. There is no external I/O inside these transactions. Retry only known transaction-abort/deadlock errors, at most twice.

Money is integer paise, bounded so all calculations fit both PostgreSQL integers and JavaScript safe integers. Database checks enforce nonnegative stock, item arithmetic and movement balances. References use a PostgreSQL sequence; sequence gaps are acceptable. Product and contact snapshots preserve historical facts. Stock restoration uses current allocated quantities; cancellation retains historical quantities and totals.

## State machine

Assignment: PLACED → PACKED → SHIPPED; PLACED/PACKED → CANCELLED. Enhanced adds SHIPPED → DELIVERED. All other transitions fail. Partial reductions are enabled independently, require an expected version, preserve status timestamps, and use full cancellation when all items are removed. Packed reductions require explicit repacking confirmation.

## Contracts and configuration

REST `/api/products`, `/api/orders`, `/api/orders/summary`, order status/cancel/items/history, product movements, verification send/verify/resend, staged evidence upload/read, `/api/config`, `/api/health`, `/api/readiness`, `/api/openapi.json` and `/api/docs`. Errors contain `error.{code,message,details?}` and `requestId`. Mutations require `Idempotency-Key`; versioned changes require `expectedVersion`. Lists use bounded offset pagination and deterministic ordering; dates are UTC inclusive-start/exclusive-end. Feature flags are validated at startup and exposed read-only; the API enforces each flag.

## Verification strategy

Unit tests cover state-machine pairs, validation, money, canonicalization and configuration. Supertest tests use actual isolated PostgreSQL and Redis, with destructive test guards. Coordinated competing requests use independent DB connections and an external row lock as a barrier. Verify final inventory and history invariants. Playwright tests exercise the deployed local UI. k6 scripts require an explicit synthetic-environment guard; record measurements only when executed. Run strict type checks, ESLint, Prettier checks and production builds. Report dependency/runtime limitations explicitly.

## Compatibility decision

The requested `inversify-express-utils` 6.5.0 requires Express ^4.21.1, Inversify ^6.0.3 and reflect-metadata ~0.2.2. Its upstream repository now marks it deprecated; retain the explicitly requested stack and document the migration risk. Enable legacy TypeScript decorators and emitted metadata; compile the API with tsc before running, rather than relying on esbuild to emit decorator metadata. Swagger is an explicit OpenAPI document served by swagger-ui-express and does not depend on decorator metadata generation.
