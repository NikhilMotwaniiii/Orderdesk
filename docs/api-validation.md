# API validation and error audit

Every controller was reviewed: catalogue and movements; order list, summary, detail and history; placement, status, cancellation and item reductions; mobile send, resend, verify and simulated delivery; evidence upload, list and file; configuration, health, readiness and documentation.

| Surface                            | Server checks                                                                                                                                                                                                                |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue / movements              | UUIDs, search/category lengths, stock enum, bounded integer page; missing products return 404                                                                                                                                |
| Order reads                        | UUIDs, status/sort/date-field enums, real calendar dates, supported date representation, ordered range, bounded pagination                                                                                                   |
| Placement                          | Object body, no unknown fields, 1–30 nested items, UUIDs, integer quantities 1–999, duplicate detection, database prices and atomic stock checks, session/mobile-bound one-use verification, customer and address validation |
| Status / cancellation              | UUID, bounded integer version, enum, allowed transition from current database state, cancellation reason, evidence identifiers and ownership/version/type checks, idempotency                                                |
| Item reductions                    | Version, reason, nested quantities 0–999, existing order products, reduction-only rule, repacking acknowledgement, atomic restoration, idempotency                                                                           |
| Mobile verification                | E.164 mobile, UUID challenge, six numeric code characters, session binding, expiry, cooldown, cumulative attempts, send/resend limits                                                                                        |
| Evidence                           | Multipart fields, UUIDs, version bounds, order existence/state, one file <=5 MB, decoded JPEG/PNG/WebP, pixel/animation limits; generated storage keys                                                                       |
| Config / health / readiness / docs | No business input; readiness returns 503 on dependency failure; documentation serves HTML/assets                                                                                                                             |

All failures use an HTTP status plus `{ error: { code, message, details? }, requestId }`. The request ID also appears in `X-Request-Id`.

| HTTP | Meaning                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------- |
| 400  | Invalid fields, malformed JSON/multipart, duplicate product, missing/invalid idempotency key, incorrect OTP               |
| 403  | Rejected browser origin                                                                                                   |
| 404  | Unknown route or unavailable resource                                                                                     |
| 409  | Stock shortage, invalid transition, stale version, conflicting idempotency payload, missing/expired/consumed verification |
| 413  | JSON or evidence size limit exceeded                                                                                      |
| 415  | Wrong request media type, unsupported JSON encoding, unsupported/undecodable image                                        |
| 429  | Request or OTP throttling; includes Retry-After                                                                           |
| 500  | Unexpected server fault; implementation details are hidden                                                                |
| 503  | Database/rate-limit dependency unavailable or evidence file temporarily unavailable                                       |

Corrections made during this audit:

- Flatten nested validation constraints into `details.fields`, retaining paths such as `items.0.quantity`, without returning submitted values.
- Show those field messages in the UI error panel; preserve upload error status, code and details in the client and display upload field messages.
- Trim human-entered text and reject whitespace-only required names, addresses and reasons; reject blank postal codes.
- Bound order versions to PostgreSQL integer range; reject invalid calendar dates and unsupported week-date inputs before database access.
- Return 404 when listing evidence for a nonexistent order.
- Return 415 for incorrect media types/unsupported JSON charsets, 400 for malformed multipart and 413 for oversized uploads.
- Return a structured 400 for malformed URL encoding and ensure its request ID is present in both the response header and body, even when routing rejects it before normal middleware.
- Map Prisma initialization failures to 503. Only JSON parser syntax failures become 400; an internal SyntaxError stays a safe 500.

## Reproduce

From the repository root, install dependencies with `npm ci` and generate Prisma with `npm run db:generate`, then:

```sh
npm test
npm run test:integration
npm run typecheck
npm run lint
```

`npm test` includes `apps/api/tests/unit.test.ts`, `docs.test.ts` and `api-errors.test.ts`. The error suite exercises real HTTP middleware/controllers and the frontend client. Database failures and missing resources are injected; its Redis counter is a test double, so this suite requires no running PostgreSQL or Redis.

Integration tests use a separate PostgreSQL database whose name ends in `_test` (default `orderdesk_test`) and Redis database 15. Create/migrate that test database before running; use TEST_DATABASE_URL and TEST_REDIS_URL to override the defaults. Never point tests at the operational database. The integration suite includes successful placement, insufficient stock and invalid status changes, plus concurrency and complete-workflow checks.

See verification.md for observed results and deployment limits. This is an endpoint audit with regression coverage; it does not prove every possible dependency failure or browser interaction.
