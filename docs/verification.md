# Verification report

Executed locally on **26 November 2026**. This report separates actual results from supplied but unexecuted infrastructure/capacity checks.

## Executed results

| Check                        | Actual result                                                                                                                                                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit tests, Vitest 4.1.12    | **69 passed**: full assignment/enhanced state-pair matrix, money, quantities/duplicates, payload validation, canonical hashes and feature configuration                                                                                       |
| PostgreSQL integration tests | **39 passed**: real native PostgreSQL 17.12; rollback, allocation, totals, snapshots, invalid states, exact restoration, replay/hash conflicts, query filters, safe seeding, enhanced verification/reductions/evidence and review regressions |
| Coordinated contention       | Included in integration suite: independent Prisma clients/API containers plus a held PostgreSQL row-lock barrier; competing placements, duplicate same-key placement, concurrent cancellation, shipping/cancellation and stale reductions     |
| Assignment browser journeys  | **4 passed** in installed Chrome through Playwright: keyboard order entry → search → pack → ship; cancellation/restoration; unavailable/stale stock; interrupted request with retained cart                                                   |
| Enhanced browser journey     | **1 passed**: synthetic OTP, customer/address review, quantity reduction, decoded packing upload, shipping and delivered state                                                                                                                |
| Strict TypeScript            | Passed for API, web and shared declarations                                                                                                                                                                                                   |
| ESLint                       | Passed with zero warnings                                                                                                                                                                                                                     |
| Formatting                   | Prettier format/check executed; source formatted consistently                                                                                                                                                                                 |
| API production compilation   | Passed with TypeScript legacy decorators and metadata                                                                                                                                                                                         |
| Next.js production build     | Passed, including all route generation. A stale generated-directory permission error required clearing `.next` and rebuilding.                                                                                                                |
| Prisma                       | Client generation passed; checked-in SQL migration applied to `orderdesk`, `orderdesk_test` and `orderdesk_load`                                                                                                                              |
| Dependency audit             | **0 known vulnerabilities** after tooling upgrades and scoped transitive fixes                                                                                                                                                                |
| Lockfile                     | `npm ci --dry-run --ignore-scripts` passed consistency validation; full dependency installation executed locally                                                                                                                              |
| Compose definition           | `docker compose config --quiet` passed                                                                                                                                                                                                        |
| k6 smoke                     | 50 maximum VUs; 284 requests; 8.97 req/s; read p95 45.47 ms; write p95 70.17 ms; 0 unexpected failures                                                                                                                                        |
| Post-load SQL audit          | 0 inventory/ledger, allocation or order-total violations; raw results retained                                                                                                                                                                |
| Actual screenshots           | Nine captures: overview, order entry, orders, detail, inventory, stock conflict, enhanced verification, enhanced detail/evidence and mobile entry                                                                                             |
| Browser diagnostics          | No uncaught page exceptions during screenshot capture                                                                                                                                                                                         |

**Total automated test cases: 113** (69 unit + 39 integration + 5 browser). See the test source for exact assertions; a passing test count is not a claim of complete security or exhaustive extended-brief coverage.

## Material verification limits

- **Redis could not execute in this Windows sandbox.** The production application requires Redis and fails closed on its absence. The local integration/browser/smoke checks used an explicitly test-only rate-limit double, never a production fallback. Real Redis Lua execution, shared-counter behavior across actual processes and Redis failure recovery still require the supplied Docker/CI environment.
- **Docker's Linux engine was unavailable.** Configuration validation succeeded, but a full clean `docker compose up --build`, container health checks and volume restart test were not executed. Native PostgreSQL, compiled API and built frontend were used for local functional verification.
- Persistence was checked with independent database connections/API instances, repeated seeding and a stopped/restarted local API. No in-memory order or inventory store exists. Container-volume persistence needs the Docker follow-up above.
- The **1,000-VU full profile was not run**. The measured 50-VU smoke used a tiny dataset and a rate-limit double and shared the workstation with compilation. Its p99 cold spikes and omitted real Redis cost are explicit in [performance](performance.md).
- The GitHub Actions workflow is supplied and includes real PostgreSQL/Redis and both browser modes; it has **not** been run on GitHub.
- Representative tests cover the mandatory assignment and major enhanced/security paths. They do not instantiate every possible scenario listed in the extended brief (for example every multi-product contention permutation or a full production failure-injection campaign).

## Final review corrections

The final review added case-normalized product IDs before duplicate checks, captured expected versions for dialog retries, offset-aware date comparison, resend codes that cannot equal their predecessor, append-only audit checks, staged-image revision rejection, and omission of disabled contact/evidence capabilities from historical response projections. Regression tests cover the material server changes. Browser tests use route-ready assertions and unambiguous error selectors.

No cloud deployment, external SMS, payment, authenticated employee identity or real customer data was introduced. Temporary local QA adapters, native database binaries and installed dependencies are excluded from the source archive.
