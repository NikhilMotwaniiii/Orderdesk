# Performance: measured scope and repeatable profiles

The design target is 1,000 concurrently active representatives. **The full 1,000-VU profile has not been executed.** The following local smoke measurement is not a production capacity claim.

## Observed smoke result — 26 November 2026

| Item                                            | Observed                                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Tool                                            | k6 1.5.0, Windows amd64                                                                                          |
| Workload                                        | Catalogue, filtered order lists, detail, placement, packing and cancellation                                     |
| Dataset                                         | Dedicated `orderdesk_load`; 12 synthetic products with 100,000 initial units each; 100 consistent fixture orders |
| Virtual users                                   | Ramp to 50 over 20 seconds, then down over 3 seconds; per-VU cookie jars and 3–7 second think time               |
| Elapsed including graceful iteration completion | Approximately 31.7 seconds                                                                                       |
| Throughput                                      | 284 requests; 8.97 requests/second; 140 completed iterations                                                     |
| Overall p50 / p95 / p99                         | 22.32 ms / 52.60 ms / 2,456.50 ms                                                                                |
| Read p50 / p95 / p99                            | 10.73 ms / 45.47 ms / 49.86 ms                                                                                   |
| Write p50 / p95 / p99                           | 32.69 ms / 70.17 ms / 2,171.59 ms                                                                                |
| Unexpected failure rate                         | 0 / 282 observed workload responses; HTTP failure metric 0 / 284 including setup                                 |
| Business conflicts                              | 0 / 282 observed workload responses                                                                              |
| Integrity audit after run                       | Zero stock/ledger mismatches; zero order-allocation mismatches; zero current/original total mismatches           |
| Orders after run                                | 144 total; the additional 44 placed/packed/cancelled workflows were consistent                                   |

Environment: Windows 10.0.26300, Intel Core i5-1334U, 12 logical CPUs, 16 GiB RAM, Node 22.21.1, native PostgreSQL 17.12, one API process with a six-connection pool. PostgreSQL initialized with 400 kB shared buffers and 25 maximum connections. Database size after the run was approximately 9.9 MB. The test shared the workstation with frontend compilation, and cold requests produced the visible p99 spikes. Database CPU/memory utilization was not instrumented.

**Redis was unavailable in the authoring sandbox.** This measurement used a temporary QA adapter with real PostgreSQL and a test-only rate-limit double. It omits real Redis/network overhead and distributed-limit behavior. The production server does not contain that adapter or an in-memory fallback. The first smoke setup attempt encountered an API that was not yet ready and exited before workload execution; the results above are from the subsequent successful run.

Raw successful k6 summary and read-only invariant results are checked in under `docs/results/`. k6 JSON threshold booleans indicate failure state (`false` means the threshold did not fail).

## Full dedicated Docker profile

Stop the ordinary Compose stack before starting this profile because the local ports overlap. A different Compose project name gives the load profile separate volumes. The API enables load mode only for a non-production database ending `_load`. The scripts additionally require explicit consent and check the API's load-environment capability before sending workload.

```sh
docker compose -p orderdesk-load -f docker-compose.yml -f docker-compose.load.yml up --build -d postgres redis init api
docker compose -p orderdesk-load -f docker-compose.yml -f docker-compose.load.yml exec -e ALLOW_LOAD_FIXTURES=orderdesk-synthetic-only -e LOAD_ORDER_COUNT=1000 api npm run db:load
docker compose -p orderdesk-load -f docker-compose.yml -f docker-compose.load.yml --profile load run --rm -e ALLOW_SYNTHETIC_LOAD=true k6
```

`operations.js` stages 50, 100, 250, 500 and 1,000 VUs over 3m20s. Targets are read p95 <300 ms, write p95 <500 ms, unexpected errors <1%, and zero integrity violations. Expected business conflicts are a separate counter; k6's generic HTTP-failure metric may include intentional 409 responses. A short run can set `SMOKE_VUS=50` and `SMOKE_DURATION=20s` on the k6 container.

`contention.js` requires `PRODUCT_ID`, an explicit local synthetic guard and a load-enabled server. Without `ORDER_ID`, twenty requests compete for a limited-stock product. With `ORDER_ID` and `ORDER_VERSION`, they compete to cancel one order. Inspect final PostgreSQL balances/movement counts; throughput alone is not an integrity assertion. The automated integration races use independent database connections and a held row-lock barrier to prove actual concurrent lock contention.

## Scaling changes to evaluate with measurements

Keep transactions short and retain deterministic product lock ordering. Budget connections across all API replicas; do not multiply large pools until PostgreSQL becomes the bottleneck. Move to timestamp/UUID cursor pagination for deep queues, shared object storage for multi-host evidence, and PgBouncer only if connection pressure warrants it. Tune office IP aggregates separately from anonymous session fairness. Observe p99 cold-start and I/O behavior, query plans, database resources and Redis latency before making a capacity claim.
