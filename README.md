# Orderdesk

One commerce operations console with the full workflow enabled: catalogue, verified synthetic customer checkout, delivery snapshots, partial cancellation, packing and delivery photo uploads, inventory history, and Placed → Packed → Shipped → Delivered. There is no application-mode switch.

## Start

Run Docker Desktop, then:

```sh
docker compose up --build -d
```

Open http://localhost:3000. Interactive API documentation: http://localhost:3000/api/docs. Existing orders and inventory remain in persistent volumes. Normal startup applies migrations and adds missing catalogue products without resetting stock.

For local Node development, copy .env.example to .env, run npm ci, start PostgreSQL/Redis, then run npm run db:generate, npm run db:migrate, npm run db:seed and npm run dev. Node 22.18+ and npm 10+ are required.

## Customer checkout and evidence

Use synthetic mobile numbers +919000000000–99. Send a code and open the simulated inbox; no real SMS is sent. Verification, delivery details, reductions, packing photos, delivery photos and delivered status are always enabled. APP_MODE and FEATURE_* switches no longer control the application.

Photo uploads appear in the Mark as packed and Mark as delivered dialogs. Choose a file or use the camera input, upload the selected photos, then confirm. Photos are optional unless REQUIRE_PACKING_EVIDENCE or REQUIRE_DELIVERY_EVIDENCE is true. JPEG, PNG and WebP are decoded, sanitized and persisted.

The simulated inbox defaults on for local development and off in production. Explicit MOCK_OTP_INSPECTION=true is forbidden with NODE_ENV=production. This unauthenticated demonstration uses synthetic data only.

## Engineering and verification

Separate Next.js and Express applications use shared transport declarations, injected domain services, Prisma and PostgreSQL transactions, conditional inventory updates, row locks, durable idempotency receipts, version checks and append-only audit records. Redis provides shared rate limits; production fails closed if it is unavailable. Local evidence requires shared storage before multiple API hosts.

Commands: npm run build, npm run typecheck, npm run lint, npm run format:check, npm test, npm run test:integration and npm run test:e2e. Browser tests now target the single complete workflow. Internal stock-test and synthetic-seed fixtures isolate customer allocation; they are not selectable application versions.

See docs/architecture/architecture.md, docs/decisions/decisions.md and docs/verification.md. Historical load measurements are retained in docs/performance.md and are not measurements of this revised checkout. Docker access from the authoring session remains blocked by the Windows engine-pipe permissions.

![Customer verification](docs/screenshots/enhanced-checkout.png)
