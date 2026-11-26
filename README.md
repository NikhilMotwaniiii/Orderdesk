# Orderdesk

**An inventory-aware commerce operations console for phone orders.** Create multi-product orders, find them quickly, and move them from placed to packed to shipped without overselling or restoring stock twice.

The default **assignment mode** works without customer verification, addresses or images. Optional enhanced operations add simulated mobile verification, delivery snapshots, quantity reductions, photo evidence and delivery confirmation. There is no login, payment processing or paid external service.

![Orderdesk overview](docs/screenshots/overview.png)

## Quick start

Install Docker Desktop with its Linux engine running, then from this repository:

```sh
docker compose up --build
```

Open **[localhost:3000](http://localhost:3000)**. Interactive API documentation is at **[localhost:3000/api/docs](http://localhost:3000/api/docs)**, with machine-readable OpenAPI at `/api/openapi.json`. Use this same-origin documentation URL for Swagger mutations; the API deliberately accepts browser origins from the configured console.

Compose starts PostgreSQL 17, Redis 7, a controlled migration/catalogue initialization, the Express API and Next.js frontend. Named volumes preserve orders, stock and evidence. Startup applies checked-in migrations and inserts only missing catalogue products. It never resets modified stock. Twelve products include low-stock and unavailable items.

To add a small consistent operational dataset:

```sh
docker compose exec api npm run db:demo
```

All demo orders use the same domain services and transactions as real requests. Repeating this seed preserves existing stock and does not advance operator-modified orders.

**Verification boundary:** the source builds and its PostgreSQL/browser checks were executed locally. Docker's Linux engine and Redis could not run in the authoring sandbox; a successful clean Docker startup and real Redis execution are not claimed. See [the verification report](docs/verification.md) for exact results and limits.

## Local development

Requires Node.js 22.18+ (below 25), npm 10+, PostgreSQL 17 and Redis. Root dependencies are installed once; separate app directories retain clear ownership. npm is a documented Windows compatibility exception to the requested pnpm preference; see [decisions](docs/decisions/decisions.md).

```sh
cp .env.example .env
npm ci
docker compose up -d postgres redis
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

PowerShell uses `Copy-Item .env.example .env`. The API reads the root `.env`; Next.js proxies `/api` to `http://localhost:4000` by default. `npm run dev` launches both apps. API source changes require restarting its dev command, which compiles decorators with TypeScript before starting Node. The Next.js app supports its normal live development reload.

For a production build locally:

```sh
npm run build
npm --prefix apps/api start
# In another terminal:
npm --prefix apps/web start
```

On Windows, stop running API/test processes before regenerating Prisma: a loaded query-engine DLL cannot be replaced. Two Next.js build workers limit resource pressure in restricted environments.

## Enhanced operations

In root `.env`, set:

```dotenv
APP_MODE=enhanced
MOCK_OTP_INSPECTION=true
```

Restart Compose with `docker compose up --build`. Enhanced checkout accepts synthetic `+919000000000`–`+919000000099` customers. **Open simulated inbox** displays the development code; no SMS is sent. Inspection must be explicitly enabled and is rejected with `NODE_ENV=production`.

Individual flags override mode defaults: `FEATURE_MOBILE_VERIFICATION`, `FEATURE_DELIVERY_DETAILS`, `FEATURE_PARTIAL_CANCELLATION`, `FEATURE_PACKING_EVIDENCE`, `FEATURE_DELIVERY_EVIDENCE`, `FEATURE_DELIVERED_STATUS`. Optional `REQUIRE_PACKING_EVIDENCE` and `REQUIRE_DELIVERY_EVIDENCE` default false. The server rejects inconsistent combinations and enforces flags independently of the UI. `/api/config` exposes current capabilities read-only.

![Order entry](docs/screenshots/create-order.png)

## Commands and tests

| Command                                      | Purpose                                                |
| -------------------------------------------- | ------------------------------------------------------ |
| `npm run dev` / `npm run build`              | Develop / build both applications                      |
| `npm run lint` / `npm run typecheck`         | ESLint and strict TypeScript                           |
| `npm run format` / `npm run format:check`    | Format / verify formatting                             |
| `npm run db:generate` / `npm run db:migrate` | Prisma client / checked-in migrations                  |
| `npm run db:seed` / `npm run db:demo`        | Missing catalogue / consistent demo orders             |
| `npm test`                                   | Unit tests                                             |
| `npm run test:integration`                   | Real PostgreSQL + Redis integration/concurrency checks |
| `npm run test:e2e`                           | Assignment-mode Playwright journeys                    |
| `npm run test:load`                          | Guarded k6 operational workload                        |
| `npm run db:load`                            | Guarded large synthetic load fixtures                  |
| `npm run db:reset`                           | Explicit guarded destructive local Compose reset       |

Integration tests require an isolated database ending `_test`. Create `orderdesk_test` in your local PostgreSQL server, then apply migrations to it. In a shell with the root environment loaded:

```sh
DATABASE_URL=postgresql://orderdesk:orderdesk_local@localhost:5432/orderdesk_test npm run db:migrate
TEST_DATABASE_URL=postgresql://orderdesk:orderdesk_local@localhost:5432/orderdesk_test npm run test:integration
```

PowerShell sets variables with `$env:DATABASE_URL='...'` and `$env:TEST_DATABASE_URL='...'`. Tests truncate only this guarded test database and use Redis database 15 by default (`TEST_REDIS_URL` overrides it). Never point test tooling at operational data. With Redis genuinely unavailable, `TEST_RATE_LIMIT_DOUBLE=true` selects an explicitly test-only counter double; this verifies PostgreSQL business integrity while **not** verifying Redis Lua execution or distributed limits. The production application has no fallback and fails closed on Redis failure.

Playwright requires a built, seeded application and Chromium (`npx playwright install chromium`). It starts API/web when absent, or reuses local servers. `PLAYWRIGHT_CHANNEL=chrome` uses installed Chrome. Enhanced journey: start API in enhanced mode with its synthetic inbox enabled, then run `E2E_MODE=enhanced npm run test:e2e`. Use synthetic data only.

The supplied GitHub Actions workflow installs locked dependencies, generates/migrates, lints, checks types/formatting, runs unit and real PostgreSQL/Redis tests, builds and runs the assignment browser journeys. The hosted workflow has not been executed from this local submission.

## Integrity and architecture

- Conditional stock deductions and all order/item/history writes share one short PostgreSQL transaction. A failed product allocation rolls everything back.
- Existing-order mutations lock the order row, check its expected version and state, then change inventory in deterministic UUID order. Concurrent cancellation/shipping cannot both succeed.
- Idempotency keys are database-backed and scoped to the operation/resource. Duplicate claims serialize, identical retries replay a public receipt, and changed payloads conflict. The frontend refreshes current order state after mutation/replay.
- Integer paise, product/price/contact snapshots, database checks, historical foreign keys and append-only audit triggers protect long-lived records.
- Controllers validate class payloads and call injected services; services own business rules/transactions; repositories own targeted data access. A single Prisma client is shared per API process.

```text
apps/web/                  Next.js App Router, feature screens and Playwright
apps/api/src/modules/      Product, order, inventory, customer, verification,
                           evidence, common and health modules
apps/api/prisma/           Schema, SQL migration and safe seed profiles
apps/api/tests/            Unit, real database and coordinated race tests
packages/contracts/       Minimal shared transport declarations
infrastructure/           Docker image and guarded k6 scenarios
docs/                     Architecture, decisions, traceability, walkthrough,
                           screenshots and actual verification results
.github/workflows/         CI definition
```

Read [architecture and transaction sequences](docs/architecture/architecture.md), [engineering decisions](docs/decisions/decisions.md), [original-requirement traceability](docs/requirements.md), and the [evaluator walkthrough](docs/walkthrough.md).

## Performance and operational limits

1,000 active representatives is a **target**, not an established capacity claim. The full k6 profile stages 50, 100, 250, 500 and 1,000 virtual users with separate cookie jars and think time; it separates business conflicts from unexpected failures. The contention script deliberately competes for limited stock or cancellation. See [performance instructions and measured results](docs/performance.md).

Lists use bounded server pagination and targeted indexes. Pool budgets must be calculated across API replicas. Multiple API hosts need shared Redis and an object-storage implementation for evidence; the default local filesystem volume is for a single host. No authenticated employee identity exists, so this is a synthetic local demonstration, not a public real-customer deployment.

Returns, refunds, real SMS, payment processing, external shipping, customer accounts and multiple warehouses are outside scope. A future return flow should have a separate return request, returned-item quantities, inspection and approval, followed by an independent refund workflow. Employee authentication/authorization, shared object storage and shipping integration can be added when requirements justify them.

To intentionally delete local Compose volumes, stop the app and set `ALLOW_LOCAL_RESET=orderdesk-local-only` before `npm run db:reset`. This is forbidden with `NODE_ENV=production`; normal seed/startup never uses it.
