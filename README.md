# Orderdesk

**Every order in view. Every step under control.**

Orderdesk is a commerce operations console for placing orders, managing fulfilment and tracking inventory. It brings customer verification, delivery details, quantity reductions, photo evidence and an order timeline into one focused interface.

![Orderdesk console](docs/screenshots/01-overview.png)

## Run it in one command

You need Docker with Docker Compose, running with Linux containers. Docker Desktop includes both on Windows and macOS. Allow internet access for the first build and keep ports **3000, 4000, 5432 and 6379** free.

Clone or download this repository, open a terminal in the folder containing `docker-compose.yml`, and run:

```sh
docker compose up --build -d
```

The first build can take several minutes. Check startup with:

```sh
docker compose ps -a
```

Wait for `api` and `web` to be healthy. The `init` service should finish with exit code **0**; it is a one-time migration and seed job, so it does not stay running.

| Open                                                                      | Purpose                               |
| ------------------------------------------------------------------------- | ------------------------------------- |
| [localhost:3000](http://localhost:3000)                                   | Operations console                    |
| [localhost:3000/api/docs](http://localhost:3000/api/docs)                 | Interactive Swagger API documentation |
| [localhost:3000/api/openapi.json](http://localhost:3000/api/openapi.json) | OpenAPI specification                 |
| [localhost:4000/api/readiness](http://localhost:4000/api/readiness)       | Database and Redis readiness          |

**No additional setup is required for this Docker path.** You do not need Node.js, a `.env` file, PostgreSQL or Redis installed on your machine, an SMS account, or API keys. Compose builds the applications, starts the database and cache, applies migrations and seeds the catalogue automatically.

## A five-minute review

1. Open the console and create an order. Select products and adjust quantities.
2. Enter a synthetic mobile number such as **+919000000021**. Send a code, open the **simulated inbox**, and verify it. No real SMS is sent.
3. Enter a synthetic customer name and delivery address, review the order, and place it. Note the order reference and updated stock.
4. Open the order and inspect its items and history. Search or filter the order list by reference, status and dates.
5. Reduce an item's quantity before shipping and check the restored inventory. Reducing every quantity to zero cancels the order. A packed order requires repacking acknowledgement when quantities change.
6. Mark the order **Packed**. Choose or capture a photo, upload it, then confirm. Mark it **Shipped**, then **Delivered**, optionally attaching delivery evidence.
7. Create another order and cancel it while Placed or Packed. Check that only its remaining allocation returns to inventory and its history records the change.

Use synthetic numbers in the range **+919000000000 through +919000000099** for the development inbox. Photos accept JPEG, PNG and WebP, with a limit of 5 MB per upload and three photos per transition. Photos are optional by default; `REQUIRE_PACKING_EVIDENCE` and `REQUIRE_DELIVERY_EVIDENCE` can make them mandatory.

![Verified customer checkout](docs/screenshots/04-customer-verification.png)

## Screenshots

See the [complete screenshot gallery](docs/screenshots/README.md) for order entry, verification, fulfilment actions, inventory, history and mobile views.

## What the project covers

| Capability              | Behavior                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Catalogue and inventory | Product search, stock visibility and inventory movement history                               |
| Order placement         | Multiple products, server-calculated prices, integer-paise totals and atomic stock allocation |
| Customer checkout       | Session-bound mobile verification and saved customer/delivery snapshots                       |
| Fulfilment              | Placed → Packed → Shipped → Delivered, with cancellation from Placed or Packed                |
| Quantity reductions     | Partial restoration before shipping, revision checks and an audit trail                       |
| Photo evidence          | Sanitized images associated with the correct order revision and transition                    |
| Operations interface    | Order search, filters, pagination, status actions and history                                 |
| API quality             | Server validation, structured errors, request IDs and interactive documentation               |

There is one complete application workflow. Verification, delivery details, reductions, evidence uploads and Delivered status are enabled by default, with no application-mode selection.

## How correctness is protected

PostgreSQL is the source of truth. Conditional stock updates and database transactions prevent overselling and roll back a multi-product order if any allocation fails. Order row locks and expected-version checks protect competing changes. Cancellation restores stock once, and partial reductions restore only the removed quantities.

Order mutations require an `Idempotency-Key`. Retrying the same request with the same key returns its stored receipt; reusing that key with different data returns a conflict. Historical product prices, customer details and delivery details are snapshots, so later changes do not rewrite earlier orders.

The API validates inputs independently of the UI. Errors include an HTTP status, a stable code, a readable message and a request ID. Nested field errors reach the client. Redis provides shared rate limits, and requests fail closed when rate limiting is unavailable. See the [API validation audit](docs/api-validation.md) for the endpoint matrix and error meanings.

## Architecture and stack

```text
Browser → Next.js console → Express API → PostgreSQL
                               ├───────→ Redis (rate limits)
                               └───────→ Evidence storage (Docker volume)
```

| Layer        | Technology                                                                     |
| ------------ | ------------------------------------------------------------------------------ |
| Frontend     | Next.js, React, TypeScript, Tailwind CSS, TanStack Query, React Hook Form, Zod |
| API          | Node.js, Express, InversifyJS, class-validator, Prisma                         |
| Data         | PostgreSQL 17, Redis 7                                                         |
| Images       | Multer and Sharp                                                               |
| Verification | Vitest, Supertest, Playwright                                                  |
| Runtime      | Docker Compose                                                                 |

```text
apps/web/              Console, forms and browser journeys
apps/api/src/          Controllers, domain services, repositories and configuration
apps/api/prisma/       Schema, SQL migrations and seed data
apps/api/tests/        Unit, API error, documentation and integration tests
packages/contracts/    Shared transport declarations
infrastructure/        Docker configuration and load scripts
docs/                  Architecture, decisions, audits and verification results
```

Read the [architecture](docs/architecture/architecture.md) and [engineering decisions](docs/decisions/decisions.md) for transaction boundaries, dependency injection and tradeoffs.

## Automated tests

Running tests locally requires **Node.js 22.18+ (below 25)** and npm 10+. This is optional for reviewers who only want to run the Docker application.

From the repository root:

```sh
npm ci
npm run db:generate
npm test
```

The default suite requires no running database or Redis. It includes:

| File under `apps/api/tests/` | Coverage                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `unit.test.ts`               | Status transitions, money, payload rules and configuration                                    |
| `docs.test.ts`               | Swagger routes and assets, including the trailing-slash regression                            |
| `api-errors.test.ts`         | Invalid requests, uploads, error status/message envelopes and frontend error propagation      |
| `integration.test.ts`        | Real database transactions, stock, idempotency, concurrent changes, verification and evidence |

**Successful placement, insufficient stock and invalid state changes are covered by automated integration tests.**

To run integration tests, start Compose first, then create and migrate an isolated test database:

```sh
docker compose exec postgres createdb -U orderdesk orderdesk_test
docker compose run --rm -e DATABASE_URL=postgresql://orderdesk:orderdesk_local@postgres:5432/orderdesk_test init npm run db:migrate
npm run test:integration
```

Create the test database once; if it already exists, skip the `createdb` command. Tests default to PostgreSQL at `localhost:5432/orderdesk_test` and Redis database **15**. They clear the test database between cases. `TEST_DATABASE_URL` and `TEST_REDIS_URL` override these defaults; the database name must end in `_test`.

For browser tests, keep the app running at localhost:3000, then run:

```sh
npx playwright install chromium
npm run test:e2e
```

Browser journeys create orders and change stock in the running app. Use a disposable local demo instance.

Additional checks:

```sh
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Latest recorded verification: **118 unit/documentation/error tests and 39 PostgreSQL/Redis integration tests passed**, along with TypeScript, API compilation and lint. The revised complete browser journeys have not been rerun. See [verification results](docs/verification.md) for scope and limitations. Historical [load measurements](docs/performance.md) are not measurements of the latest checkout revision.

## Database, configuration and persistence

Compose connects the API to PostgreSQL using the internal hostname `postgres`; reviewers do not connect it manually. For an optional database viewer on your machine:

| Setting     | Local value       |
| ----------- | ----------------- |
| Host / port | `localhost:5432`  |
| Database    | `orderdesk`       |
| Username    | `orderdesk`       |
| Password    | `orderdesk_local` |

These are local demonstration defaults. Database data, Redis data and evidence files use named Docker volumes. Restarting containers preserves them, and startup seeding does not reset modified inventory.

```sh
docker compose down
```

This stops the application and preserves its volumes. **`docker compose down -v` deletes local orders, inventory changes and uploaded evidence**, returning the next startup to fresh seeded data.

Keep `.env` out of Git. The committed [`.env.example`](.env.example) documents settings for local Node processes; Docker evaluation works without it. The development inbox is disabled by default in production, and enabling it explicitly with `NODE_ENV=production` is rejected.

## Local development without Docker application containers

This is an alternative development path. Start PostgreSQL and Redis (installed locally or using `docker compose up -d postgres redis`), copy `.env.example` to `.env`, then run:

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Do not run the full Compose app at the same time as local app processes, because both use ports 3000 and 4000. Root npm scripts manage the separate frontend and API applications through one dependency installation and lockfile.

## Troubleshooting

| Symptom                             | Action                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| Docker daemon unavailable           | Start Docker Desktop and select Linux containers                                                |
| Port already allocated              | Stop the service occupying 3000, 4000, 5432 or 6379                                             |
| App not ready after the first build | Check `docker compose ps -a`, then `docker compose logs init api web postgres redis`            |
| `init` shows Exited (0)             | Expected: migrations and catalogue seeding completed                                            |
| Code changes are not visible        | Run `docker compose up --build -d api web`, then refresh                                        |
| No simulated OTP is visible         | Use the synthetic number range above and the same browser session; keep the local inbox enabled |
| PostgreSQL is not installed locally | No installation is needed for the Docker path; Compose supplies it                              |

## Scope and limitations

This is a local operations demonstration using synthetic data. SMS delivery is simulated. Signed anonymous sessions correlate actions; employee authentication, role-based access and a real SMS provider are not implemented. Evidence is stored locally and requires shared storage before deploying multiple API hosts.

The Compose configuration targets local evaluation, not a hardened public deployment. A clean container rebuild could not be independently verified in the authoring environment because Windows Docker engine access was restricted; that limitation is recorded alongside the completed checks.

For more detail, see the [walkthrough](docs/walkthrough.md), [requirements](docs/requirements.md), [API audit](docs/api-validation.md) and [verification record](docs/verification.md).
