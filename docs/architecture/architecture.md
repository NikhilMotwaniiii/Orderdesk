> Revised scope: Orderdesk has one complete workflow. APP_MODE and capability-disable environment switches are removed. Verification, delivery details, reductions, evidence and Delivered status are always enabled. Only photo requirements and the development inbox remain configurable.

# Architecture and consistency

Orderdesk is a modular monolith with an independently built Next.js console and Express API. PostgreSQL is authoritative. Redis holds disposable rate-limit counters. There are no authenticated employee identities, microservices or payment integrations.

```mermaid
flowchart LR
  Browser -->|same-origin /api| Next[Next.js App Router]
  Next --> Express[Decorated Express controllers]
  Express --> Services[Injected domain services]
  Services --> Repositories[Transaction-aware repositories]
  Repositories --> PG[(PostgreSQL)]
  Express --> Redis[(Redis limits)]
  Services --> Storage[Evidence storage provider]
```

## Module boundaries

| Module       | Responsibility                                                                  |
| ------------ | ------------------------------------------------------------------------------- |
| product      | Active catalogue, product projection and movement lookup                        |
| order        | Placement, read projections, explicit state machine, fulfilment, reductions     |
| inventory    | Conditional allocation, restoration and movement recording                      |
| customer     | Verified contact persistence and immutable order snapshots                      |
| verification | Challenge rules, keyed digests, session-bound proof and simulated SMS           |
| evidence     | Decode/sanitize staged images, link to revisions, orphan cleanup                |
| common       | DTO validation, request context, errors, transaction/idempotency, limits, money |
| health       | Capability discovery, liveness and dependency readiness                         |

Inversify binds module-specific symbols to interfaces. Controllers validate class payloads and call services. They contain no Prisma calls or state rules. Services own transactions; every participating repository and inventory/customer operation receives the same `Prisma.TransactionClient`. One Prisma client is constructed per API process. `BaseRepository` provides only the shared client; it deliberately does not become a generic query framework.

`packages/contracts` contains transport declarations only. The web uses Server Components for route entry points and Client Components for interactive feature screens. TanStack Query owns server state; React owns cart/dialog state. React Hook Form and Zod validate enhanced customer forms. Local shadcn-style Button and Radix Dialog primitives provide consistent keyboard and focus behavior. No state is represented as committed until the API confirms it.

## Entity model

```mermaid
erDiagram
  product ||--o{ orderItem : snapshots
  product ||--o{ inventoryMovement : changes
  customer ||--o{ customerAddress : has
  customer o|--o{ order : contact
  order ||--|{ orderItem : contains
  order ||--|{ orderStatusHistory : transitions
  order ||--o{ orderModification : reductions
  orderModification ||--|{ orderModificationItem : details
  orderItem ||--o{ orderModificationItem : revised
  order ||--o{ inventoryMovement : allocates
  order ||--o{ orderEvidence : evidence
  orderStatusHistory o|--o{ orderEvidence : links
```

All IDs are UUIDs. Timestamps use `timestamptz(3)` and serialize as UTC ISO strings. `statusChangedAtUtc` maps to `status_changed_at`. Money uses integer paise with an order limit of 2,000,000,000 paise. Current and original amounts are separate. Current quantities are retained at zero after a partial removal; full cancellation retains the remaining line items and historical amount.

`mobileVerification` holds keyed OTP/proof digests, expiry and attempt budgets. `idempotencyRequest` holds scoped keys, canonical request hashes and minimal public receipts, avoiding duplicate address or mobile data.

## State machine

```mermaid
stateDiagram-v2
  [*] --> PLACED
  PLACED --> PACKED
  PACKED --> SHIPPED
  PLACED --> CANCELLED
  PACKED --> CANCELLED
  SHIPPED --> DELIVERED: delivery confirmation
```

No skipped, backward or terminal-state transitions are permitted. SHIPPED can advance to DELIVERED; DELIVERED and CANCELLED are terminal. Quantity reductions preserve status and its timestamp, increment the order version, and create detailed modification rows. Removing all remaining quantities invokes the same full cancellation operation. Packed reductions require explicit physical repacking confirmation.

## Placement transaction

```mermaid
sequenceDiagram
  participant HTTP
  participant Service
  participant PG as PostgreSQL
  HTTP->>Service: validated items + Idempotency-Key
  Service->>PG: BEGIN READ COMMITTED
  Service->>PG: advisory lock(scoped key), check receipt/hash
  Service->>PG: consume verification proof if enabled
  loop products sorted by normalized UUID
    Service->>PG: UPDATE stock = stock - qty WHERE stock >= qty
    PG-->>Service: affected row count + locked product snapshot
  end
  Service->>PG: create order + items + PLACED history
  Service->>PG: append inventory movements + idempotency receipt
  Service->>PG: COMMIT
  Service-->>HTTP: 201 public receipt
```

Any thrown failure rolls back every write, including consumed verification proof. Prices come from the database. References use a PostgreSQL sequence; failures may leave reference gaps. No network or filesystem I/O occurs inside this transaction.

## Cancellation transaction

1. Begin; lock the scoped idempotency key and check replay/hash.
2. Lock the order row using `SELECT ... FOR UPDATE`.
3. Check expected version and persisted state.
4. Restore current allocations in sorted product UUID order; append movements.
5. Change state, increment version, set status/milestone timestamps and append history.
6. Store the public receipt and commit.

Competing cancellation/shipping/reduction requests serialize on the same order row. The loser sees the new version/state and cannot restore stock. Both cancellation endpoints use this one operation and idempotency scope. A replay returns the original receipt; clients invalidate and fetch current authoritative data.

READ COMMITTED is sufficient because stock changes are conditional atomic writes, and every existing-order mutation locks its row before validating state/version. The lock ordering is idempotency → order (when applicable) → sorted products. Known transaction-abort/deadlock codes receive at most two retries around the entire transaction. Busy/time-out failures return a safe 503. Interactive transactions have finite timeouts.

## Constraints and indexes

SQL checks enforce stock/price/quantity/total bounds, line arithmetic, movement signs/balances and modification deltas. Append-only triggers protect status, inventory and modification audit tables. Historical foreign keys restrict deletes. Unique operation/product movements permit repeated distinct partial reductions while preventing duplicate movement entries within an operation.

Order indexes support status/date queues and deterministic date/id sorting. A trigram GIN index supports case-insensitive contains reference searches; very short searches may still scan. There is no speculative total-amount index. Lists use capped offset pagination (100 rows; at most page 1000). Deep pagination is bounded; a larger installation should replace it with cursor pagination using matching timestamp/UUID indexes. Product catalogue reads are capped at 200 products; expand to server pagination before enlarging the catalogue beyond that bound.

## Idempotency retention

Successful receipts are retained indefinitely in this assignment; keys cannot silently become reusable after restart. Failed transactions create no receipt, so a corrected logical operation uses a new key and unknown outcomes retry the same key/payload. Transaction-scoped advisory locks serialize duplicate claims without catching a uniqueness error inside an aborted transaction. SHA-256 hashes use a canonical object representation; arrays remain ordered and item IDs are normalized/sorted. A future retention policy should retain a permanent key tombstone or explicitly define an expiry contract.

## Evidence and verification

Uploads are bounded, decoded from actual bytes with a pixel limit, rotated, resized and re-encoded as metadata-free WebP. Original filenames never become paths. Generated storage keys are validated. Staged records bind order, session, revision and evidence type. A successful transition attaches at most three eligible images in its transaction. Expired/conflicting uploads remain unlinked and are cleaned after one hour. Filesystem writes and database writes are intentionally separate; cleanup also removes old files without a database record.

OTP challenges expire in five minutes, allow five failures, two resends and a 30-second cooldown. Resend does not reset attempts. Additional mobile/session/IP Redis limits prevent recreation bypass. Keyed digests use a server secret. Proofs bind mobile and signed anonymous session and are consumed in the placement transaction. The development inbox accepts only synthetic +919000000000–99 numbers, requires an explicit flag and is forbidden with NODE_ENV=production. No real SMS is sent.

## Operational scaling

Run stateless API replicas behind an origin-preserving load balancer, explicitly configure trusted proxy hops, and use shared Redis. Budget PostgreSQL connections across replicas: for example four replicas × ten connections plus migrations/admin headroom, rather than a large pool on every replica. Evaluate PgBouncer only when measured connection pressure justifies it. Local evidence needs a shared object-store provider before multiple API hosts; the storage interface is the extension point. Redis failure rejects business requests with 503 instead of allowing unlimited OTP or write traffic.

The read/write rate limits use independent atomic Redis keys for sessions and IP aggregates; only mutations use a service-wide overload counter. A shared office IP has a high aggregate threshold while session limits provide fairness. Exact limits and the fixed-window boundary burst allowance are tuning assumptions. Liveness avoids dependency I/O; readiness checks PostgreSQL and Redis. Structured logs contain request ID, method, route, duration, status and error code, without bodies, cookies, addresses, OTPs or proof tokens.
