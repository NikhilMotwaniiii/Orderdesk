# Orderdesk

One commerce operations console with the full workflow enabled: catalogue, verified synthetic customer checkout, delivery snapshots, partial cancellation, packing and delivery photo uploads, inventory history, and Placed → Packed → Shipped → Delivered. There is no application-mode switch.

## Start

Prerequisites: Docker with Docker Compose installed and running with Linux containers, internet access for the first build, and free local ports 3000, 4000, 5432 and 6379. Docker Desktop includes Compose on Windows/macOS.

Extract or clone the source, open a terminal in the `orderdesk` folder containing `docker-compose.yml`, then run:

```sh
docker compose up --build -d
```

The first build can take several minutes. Check `docker compose ps` and wait for the API and web services to be healthy, then open http://localhost:3000. Interactive API documentation: http://localhost:3000/api/docs.

For this Docker path, no Node.js/npm installation, `.env` creation, separate database/Redis installation, manual migration/seeding, SMS account or API keys are required. Compose provides local defaults, installs dependencies, builds both apps, starts PostgreSQL/Redis, applies migrations and seeds the catalogue automatically. Existing orders and inventory remain in persistent volumes; startup never resets modified stock.

If a service fails, inspect `docker compose logs init api web`. The local-development instructions below are an alternative to Docker, not additional required setup.

For local Node development, copy .env.example to .env, run npm ci, start PostgreSQL/Redis, then run npm run db:generate, npm run db:migrate, npm run db:seed and npm run dev. Node 22.18+ and npm 10+ are required.

## Customer checkout and evidence

Use synthetic mobile numbers +919000000000–99. Send a code and open the simulated inbox; no real SMS is sent. Verification, delivery details, reductions, packing photos, delivery photos and delivered status are always enabled. APP_MODE and FEATURE_* switches no longer control the application.

Photo uploads appear in the Mark as packed and Mark as delivered dialogs. Choose a file or use the camera input, upload the selected photos, then confirm. Photos are optional unless REQUIRE_PACKING_EVIDENCE or REQUIRE_DELIVERY_EVIDENCE is true. JPEG, PNG and WebP are decoded, sanitized and persisted.

The simulated inbox defaults on for local development and off in production. Explicit MOCK_OTP_INSPECTION=true is forbidden with NODE_ENV=production. This unauthenticated demonstration uses synthetic data only.

## Engineering and verification

Separate Next.js and Express applications use shared transport declarations, injected domain services, Prisma and PostgreSQL transactions, conditional inventory updates, row locks, durable idempotency receipts, version checks and append-only audit records. Redis provides shared rate limits; production fails closed if it is unavailable. Local evidence requires shared storage before multiple API hosts.

Commands: npm run build, npm run typecheck, npm run lint, npm run format:check, npm test, npm run test:integration and npm run test:e2e. Browser tests now target the single complete workflow. Internal stock-test and synthetic-seed fixtures isolate customer allocation; they are not selectable application versions.

API validation, HTTP error meanings and test coverage are documented in [docs/api-validation.md](docs/api-validation.md).

See docs/architecture/architecture.md, docs/decisions/decisions.md and docs/verification.md. Historical load measurements are retained in docs/performance.md and are not measurements of this revised checkout. Docker access from the authoring session remains blocked by the Windows engine-pipe permissions.

![Customer verification](docs/screenshots/enhanced-checkout.png)
