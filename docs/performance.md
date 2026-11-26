# Performance

The current single-workflow profile in infrastructure/load-tests/operations.js exercises catalogue/list/detail reads and fulfilment of seeded orders. It requires an explicitly load-enabled database ending _load and ALLOW_SYNTHETIC_LOAD=true. It does not bypass customer verification for public order placement.

A prior revision achieved 8.97 requests/second with 50 peak virtual users, read p95 45.47 ms and write p95 70.17 ms. That run used real PostgreSQL and a test-only rate-limit double. Raw historical measurements remain under docs/results; they have not been rerun for the current revision. Full 1,000-user capacity and real Redis performance remain unverified.
