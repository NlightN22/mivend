# Sync architecture

Data exchange between hub, branches, and the legacy ERP.

**Target direction (decided, not yet implemented — see
`docs/ai/erp-integration-service-decision.md`):** the central hub no longer talks to the legacy
ERP directly. A separate Integration Service (its own project, not part of this monorepo) owns
the ERP-facing side of the exchange and exchanges data with this repo over Kafka **in both
directions** — inbound entity events (catalog/prices/stock) and outbound business events
(order-registration, reservations, payment confirmations) alike. There is no synchronous RPC
channel in the target design — see "Why Kafka both ways, not Kafka + RPC" below. The sections
below describe both the current, still-live direct-ERP-adapter shape and the target shape — read
`erp-integration-service-decision.md` before changing anything in `plugin-sync`.

---

## Topology

Decided (#443): the hub-to-branch transport moves from RabbitMQ to the same Kafka broker, see `docs/sync-kafka-transport.md` (topic rules, per-branch visibility, retention, offline catch-up). The RabbitMQ sections below describe the current implementation until it is replaced.

Current (still live):

```
[Legacy ERP]
     ↕ HTTP adapter (plugin-sync, central only)
[Central Hub]
     ↕ RabbitMQ (cloud, durable queues)
     ├── [Branch A]
     ├── [Branch B]
     └── [Branch ...]
```

Target (decided, not yet implemented):

```
[Legacy ERP]
     ↕ (owned entirely by Integration Service — this repo never talks to the ERP)
[Integration Service]           ← separate project, not part of this monorepo
     ↕ Kafka, bidirectional (inbound: catalog/prices/stock; outbound: order-registration,
        reservations, payment confirmations — each topic schema-registered by its own producer)
[Central Hub]
     ↕ RabbitMQ (cloud, durable queues)
     ├── [Branch A]
     ├── [Branch B]
     └── [Branch ...]
```

### Why Kafka both ways, not Kafka + a synchronous RPC channel

An earlier pass at this document had the central hub using Kafka for inbound events and a
synchronous RPC channel (tRPC, mirroring Integration Service's own internal stack) for outbound
commands/queries. That was based on a partial reading of Integration Service's own design and
was wrong: their own architecture already routes outbound business commands (order-registration,
reservations, payment confirmations) through Kafka too — the hub publishes a business event
(e.g. `OrderSubmitted`), Integration Service's own consumer turns it into a durable outbound
command, delivered to the ERP on the ERP's own regulated-job PULL/ACK cycle. A synchronous RPC channel is
reserved there only for genuinely rare cases needing an immediate real-time answer (e.g. a
credit-limit check at order time) — explicitly not the default transport, and not needed for
anything in this repo's current scope. Adopt the same default here: **one transport
(Kafka, bidirectional) for the whole exchange**, not two, until a concrete case is identified that
actually cannot tolerate the regulated-job cycle's latency.

- The central hub is the **only** node that talks to Integration Service over Kafka — branches
  never do, exactly as they never talked to the ERP directly under the current shape.
- Branches never call the ERP, and never will call Integration Service, directly.
- All hub↔branch communication goes through RabbitMQ — never direct HTTP between instances. This
  part of the topology is unaffected by the Integration Service migration: it is scoped entirely
  to the hub↔branch boundary, not the hub↔ERP boundary.
- Branch instances operate fully offline when RabbitMQ is unavailable.
- With `RABBITMQ_URL` unset the transport is off: no connection, the outbox is not written or drained, consumers do not subscribe, and the server starts and passes health checks without a broker (production while no branch exists).

---

## Data flow directions

| Data                          | Direction                                                     | Authority            | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product catalog               | ERP → Hub → Branch                                            | ERP                  | Read-only on branches                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Price types                   | ERP → Hub → Branch                                            | ERP                  | Upserted by code, never created manually                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Prices per variant            | ERP → Hub → Branch                                            | ERP                  | Per price type, per variant                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Customer master data          | ERP → Hub → Branch                                            | ERP                  | Branches may enrich (trade points, notes), not override                                                                                                                                                                                                                                                                                                                                                                                                    |
| Credit terms / limits         | ERP → Hub → Branch                                            | ERP                  |                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Orders                        | Bidirectional (Hub → Branch or Branch → Hub → ERP, per order) | Originating instance | Direction is decided per-order by `sourceInstanceId` — a customer order (always placed on the Storefront, Central-hosted) or a remote manager's order placed directly on Central both flow Hub → Branch for fulfillment; a branch-local operator's order flows Branch → Hub → ERP as before. See `docs/architecture.md`'s "Orders: direction follows the instance of origin" for the full reasoning — do not assume orders always originate at the branch. |
| Inventory levels              | Branch → Hub                                                  | Branch               | Hub aggregates; does not modify branch stock                                                                                                                                                                                                                                                                                                                                                                                                               |
| Reservations                  | Branch → Central                                              | Branch               | Hub aggregates for reporting; branch is source of truth                                                                                                                                                                                                                                                                                                                                                                                                    |
| Administrator / user accounts | Central → Branch                                              | Central              | Read-only replica on branches, including the password hash — see docs/architecture.md's "User identity: Central is master, not federated"                                                                                                                                                                                                                                                                                                                  |

---

## Cross-instance correlation keys

An event payload must never carry a sending instance's native (auto-increment) id as the way the
receiving side finds the corresponding local row — that id is per-instance and meaningless on
the other side (the same class of gotcha the backend-plugin-rules skill documents for GraphQL input-arg ids). Every
synced entity type needs a stable, cross-instance-safe correlation key, resolved on write:

| Entity                   | Correlation key                                          | Why                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product / ProductVariant | `Product.customFields.externalId` / `ProductVariant.sku` | Already ERP-sourced and globally unique — `PriceHandler` already correlates by `sku`, no new field needed                                                        |
| Customer                 | `emailAddress`                                           | Already globally unique — `CustomerHandler` already correlates by it, no new field needed                                                                        |
| Counterparty             | `erpId`                                                  | Already the ERP's own stable id                                                                                                                                  |
| Administrator            | `customFields.sourceAdministratorId`                     | Administrator has no natural external key; stamped on the **branch-side replica only**, never set on Central. See `AdministratorSyncService`.                    |
| Order                    | `customFields.sourceOrderId`                             | An order has no natural external key either; stamped on the **receiving side's local copy only**, never set on the originating instance. See `OrderSyncService`. |

Rule of thumb: if the entity already has an ERP-assigned identifier used elsewhere for
idempotent upsert (`sku`, `erpId`, `emailAddress`), reuse it — don't add a redundant sync-specific
field. Only add a new `sourceXId` custom field when the entity has no such natural key of its own
(Administrator, Order).

---

## Hub → Branch (downstream)

### Outbox on the hub

When the hub receives data from the ERP (or generates domain events), it writes a record to
the `sync_outbox` table **in the same database transaction** as the business data change.

```
ERP push / polling adapter
    → hub service updates DB row
    → hub service inserts sync_outbox row       ← same transaction
    → commit

Background worker (BullMQ)
    → reads undelivered outbox rows
    → publishes SyncEvent to RabbitMQ exchange
    → marks outbox row as delivered
```

### RabbitMQ routing

- One **topic exchange** (`mivend.sync`).
- Each branch has its own **durable queue** (`sync.branch-a`, `sync.branch-b`, …); Central has its
  own (`sync.central`) for the Branch → Central direction.
- **Routing key: `<eventType>.<target>`** — e.g. `product.updated.all-branches`,
  `order.created.branch-a`, `order.created.central`. `target` is the same value already stored on
  the `sync_outbox` row, not separate metadata.
- **Every queue binds with a specific pattern, never a bare `#`.** A branch binds to
  `#.<own-branch-id>` and `#.all-branches`; Central binds to `#.central`. (A leading `#`, not `*`
  — `eventType` itself already contains a dot, e.g. `order.created`, so the routing key has a
  variable number of segments before the target suffix; `*` only matches exactly one word.)
  "Bind everything with `#` and filter in application code" was tried first and rejected as a
  recognized RabbitMQ anti-pattern — the broker should do the filtering it's designed for, not
  push a hand-maintained "skip if not for me" branch into every consumer for every event type it
  was never meant to receive (including its own self-published broadcasts, if a queue's binding
  were wide enough to catch them).

### Branch consumer

- Each branch runs a RabbitMQ consumer via `plugin-sync`.
- Central runs its own separate consumer for the Branch → Central direction (see "Orders:
  direction follows the instance of origin" in `docs/architecture.md`).
- Every consumer defensively skips a message whose `sourceInstanceId` equals its own — not
  load-bearing given the routing-key scheme above, but cheap insurance.
- Messages are acked only after the local DB write commits successfully.
- On failure: message is nacked with requeue; exponential backoff via dead-letter exchange.

---

## Branch → Hub (upstream)

Branch-originated events (orders, inventory deltas) use the same outbox pattern on the branch side.

```
Branch user action (place order, adjust stock)
    → branch service updates DB row
    → branch service inserts sync_outbox row    ← same transaction
    → commit

Background worker (BullMQ)
    → reads undelivered outbox rows
    → publishes SyncEvent to hub-bound queue in RabbitMQ
    → marks outbox row as delivered

Hub consumer
    → receives event
    → writes to hub DB
    → forwards to ERP adapter (for orders)
```

---

## SyncEvent envelope

Every message in RabbitMQ uses a standard envelope (defined in `packages/shared`):

```typescript
interface SyncEvent<T = unknown> {
    eventId: string; // UUIDv4, globally unique
    eventType: string; // e.g. "product.updated"
    sourceInstanceId: string; // "hub" | "branch-a" | ...
    timestamp: string; // ISO 8601
    payload: T;
}
```

Consumers use `eventId` for idempotency — duplicate delivery must be a no-op.

---

## Outbox table

```sql
CREATE TABLE sync_outbox (
    id              BIGSERIAL PRIMARY KEY,
    event_id        UUID NOT NULL UNIQUE,
    event_type      VARCHAR NOT NULL,
    payload         JSONB NOT NULL,
    target          VARCHAR NOT NULL,   -- "all-branches" | "branch-a" | "hub"
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    delivered_at    TIMESTAMPTZ,
    retry_count     INT NOT NULL DEFAULT 0,
    last_error      TEXT,
    last_error_at   TIMESTAMPTZ
);

CREATE INDEX sync_outbox_undelivered ON sync_outbox (created_at)
    WHERE delivered_at IS NULL;
```

The outbox worker queries only rows where `delivered_at IS NULL`.

---

## ERP adapter interface (current — being superseded)

`plugin-sync` exposes an internal adapter interface that the ERP integration must implement.
This keeps ERP-specific protocol details isolated from the rest of the system.

```typescript
interface ErpAdapter {
    /** Pull pending changes from ERP since the given cursor. */
    fetchChanges(since: Date): Promise<ErpChangeSet>;

    /** Push a confirmed order to ERP. */
    pushOrder(order: Order): Promise<ErpOrderRef>;

    /** Push inventory delta to ERP. */
    pushInventoryDelta(delta: InventoryDelta): Promise<void>;
}
```

The concrete implementation (HTTP, file exchange, direct DB — whatever the ERP supports) is
injected via plugin options and never referenced directly in domain code.

**This interface is superseded end-to-end by the Integration Service direction** (see
`docs/ai/erp-integration-service-decision.md`), inbound and outbound alike — not implemented yet,
kept here only as the current, still-running shape:

- `fetchChanges` (catalog/price/stock polling) is replaced by a Kafka consumer subscribed to
  Integration Service's entity-event topics — no polling, no cursor, delivery is push-based.
- `pushOrder`/`pushInventoryDelta` (direct HTTP to the ERP) is replaced by publishing a MiVend
  business event (e.g. `OrderSubmitted`) to Kafka — via this repo's own outbox pattern, the same
  shape already used for `sync_outbox`/RabbitMQ — that Integration Service's own consumer turns
  into a durable outbound command, delivered to the ERP on the ERP's own regulated-job pull/ack cycle. This
  repo never calls ERP, or Integration Service, synchronously for this — no RPC channel, Kafka
  both ways (see "Why Kafka both ways" above).

Do not extend or "fix" `ErpAdapter` for new functionality — new work in this area should target
the Integration Service shape instead. See `erp-integration-service-decision.md`'s "Not yet done"
section for what's actually unblocked to start.

---

## Conflict resolution

Conflicts arise only for bidirectional data (customer enrichment fields).

**Rule:** the ERP is the master for all core fields (name, INN, credit limit).  
Branch-owned fields (trade points, local notes) are stored in separate columns and are never
overwritten by a sync from the hub.

There is no merge/CRDT logic. If a conflict is detected (same row modified on two sides before
sync), the hub side wins for ERP-owned fields; branch side wins for branch-owned fields.

---

## Retry and failure handling

- All sync jobs are persisted in the outbox before being sent. A crashed worker loses nothing.
- RabbitMQ messages are published with `persistent: true` (survives broker restart).
- Consumer acks the message only after local commit. Nack + requeue on failure.
- After N retries (configurable), message is routed to a dead-letter queue for manual inspection.
- Dead-letter queue triggers an alert (log + optional webhook). No silent drops.
- Outbox rows that fail delivery are retried with exponential backoff: 1 s, 5 s, 30 s, 5 min, …

---

## Idempotency requirements

Every consumer **must** be idempotent. The same `eventId` arriving twice must produce the same
result as receiving it once.

Implementation pattern:

```typescript
const existing = await repo.findOne({ where: { eventId } });
if (existing) return; // already processed

// ... apply change ...
await repo.save({ eventId, ...data });
```

Use a unique index on `eventId` in any processed-events log table as a hard safety net.

---

## Exchange health from Integration Service (issue #386)

`plugin-erp-integration` (central hub) reads `GET /api/ops/v1/exchange-health` every minute
(`EXCHANGE_HEALTH_POLL_INTERVAL_MS`) with a dedicated read-only key `INTEGRATION_SERVICE_OPS_API_KEY`
(`X-Api-Key`; never the reconciliation/replay key, never logged or returned by the API). The last answer is
one row in `exchange_health_snapshot`, shown on the admin Integration health page (tab "Exchange") and behind the
`exchangeHealth` admin query (`ManageErpIntegration`).

- `OK` / `DEGRADED` / `DOWN`: the service's own overall status (worst of the ingest, pull and ack channels).
  `DEGRADED` is a backlog older than its threshold or a delivered command left unacknowledged; `DOWN` is the ERP
  making no call at all for longer than the pull threshold. Failures in the last 24 h and open resync signals are
  shown but are not part of the overall status.
- `UNKNOWN` with a reason, never green or empty: `NOT_CONFIGURED` (no base URL or ops key), `UNAUTHORIZED`
  (401/403), `TIMEOUT`, `UNREACHABLE`, `SERVER_ERROR` (other non-2xx), `BAD_RESPONSE` (not JSON, or a status or
  channel missing), `NEVER_POLLED`, `STALE` (no poll for three intervals, the worker stopped).
- The overall status mixes 1C exchange, Kafka publication, reconciliation parity and the database, so the manager
  portal shows one badge per `scopes[]` entry (`onec-exchange`, `publication`, `parity`, `database`; names and
  `degradedBy[].reasonCode` are translated client-side, unknown codes fall back to the raw code) and never a single
  overall badge. Both arrays live in the snapshot's JSON payload; an older body reads as empty and shows "no data".
- Unknown response fields are ignored; the schema only adds fields.
- Alerts (existing admin alert path, no new channel): an error alert on `DOWN` and a warning alert on `DEGRADED`,
  a warning alert on `UNKNOWN`, except `NOT_CONFIGURED` and `NEVER_POLLED` (dev and branch hubs stay quiet); all link to the page.

## Reconciliation against Integration Service (issue #84)

Idempotent consumers and outbox/inbox retries (above) guarantee no message is silently dropped,
but they don't detect a gap that never arrived as a message in the first place (e.g. a stalled
upstream publish, or a very large backlog that takes hours to drain — see #82/#84's own incident
write-up). `plugin-erp-integration` runs a periodic reconciliation check against Integration
Service's own `GET /api/reconciliation/v1/summary?aggregateType=<type>` endpoint
(`integration.example.com`, `X-Api-Key` auth via `INTEGRATION_SERVICE_API_KEY`), comparing its
`activeCount` per entity type against mivend's own local count for the same type.

- **Scope (#305)**: the summary endpoint now supports 31 aggregate types. The first thirteen are compared:
  `category`, `organization`, `warehouse`, `priceType`, `product`, `price`, `stock`, `unit`, `department`,
  `stockOrganization`, `user`, `contract`, `pointOfSale` (local count: active rows of `contract` and
  `trading_point`; rows whose counterparty is missing are never stored, so they are not in the local count and are
  subtracted from the upstream figure). A named active point with no address is applied but never stored (no row is
  created until an address arrives); the local `pointOfSale` count adds those as a bridge (owner has not decided to create them), taken from the latest applied event
  per point whose counterparty is known. Prod upstream figures at the time of writing: contract 17677 (count 18599,
  active 18360, minus 683 unresolved) and pointOfSale 5085 (7261 minus 2176); local count not yet compared on prod. Every other consumed stream is in one of two lists (`RECONCILED_STREAMS`, `NOT_COMPARABLE_STREAMS`) in `reconciled-streams.ts`,
  and a unit test fails when a stream in `ALL_INBOUND_STREAMS` is in none or in more than one:
  - `NOT_COMPARABLE_STREAMS` (with a reason): `offer` (deliberate no-op), `storage-location` (upstream counts
    rows without an organization and tombstones, mivend stores neither), the order result streams (events),
    `vat-rate` (generated upstream).
  - Upstream rows stored with an unresolved relation are already inside `activeCount`; the compared figure is
    `activeCount - unresolvedActiveCount` (or `count - unresolvedLinkCount` when there is no active concept); when the summary carries `unresolvedProductActiveCount` / `unresolvedProductCount` those are subtracted instead, because rows with only a unit unresolved are stored locally;
    null counts as 0. The figure stored in an issue is this net value; look at the unresolved rows in Integration
    Service. A summary with more unresolved rows than total is rejected and the type is skipped.
  - Compared since the endpoint covers them (rules in `reconciliation-row-counts.ts`, count = rows upstream counts as
    active): `position`, `counterparty`, `region`, `legalForm`, `bank`, `bankAccount` (`isActive`);
    `manufacturer` (`isActive` rows with a name; products create nameless placeholders); `productPhoto`, `grantedDiscount`,
    `grantedRetroBonus`, `settlementBalance`, `settlementDocumentType` (not `isDeleted`); `discountSetup` (every
    row but those cancelled, since unevaluated setups are stored inactive yet counted upstream); `retroBonusSetup`
    (`active`, unevaluable filters stay active); `orderStatus` (`source = 'erp'`, not deleted). A photo whose product
    has not arrived is parked, so it is missing locally until then.
  - Upstream activeRule per type (per the Integration Service reconciliation registry):
    `position`, `counterparty`, `region`, `legalForm`, `bank`, `bankAccount`, `discountSetup`, `retroBonusSetup`:
    "isActive = true and not deleted"; `grantedDiscount`, `grantedRetroBonus`,
    `settlementBalance`: "not deleted"; `manufacturer`: `is_active = true`, count includes
    tombstones; `productPhoto`: activeCount is `status = 'ready' AND position IS NOT NULL`
    (published photos; count also holds rejected ones), compared by activeCount; IS publishes only
    published photos (prod inbox: 15590 photo events, 15566 live rows, none of the 3517 rejected), so the local count needs no position filter; `settlementDocumentType`, `orderStatus`: activeCount = count, no deletion concept
    (our local figure still excludes deleted and non-ERP rows, to be confirmed with prod numbers).
  - `manufacturer`: a deletion/deactivation event (`isDeleted`, or `isActive` not true since an absent flag means inactive, name may be empty) sets the local
    `isActive = false`; the row and its name stay so products remain labelled, and a later active event reactivates it. Rows deleted upstream before this fix stay active locally until
    the manufacturer stream is replayed for them (`POST /api/resync/v1/replay` by entityId); afterwards the local
    count should equal upstream `activeCount` (2543 on prod).
  - `productPhoto`: rows parked on a missing product (inbox `dependency_missing`, the muted per-stream badge) leave the
    local count below upstream until the product arrives; upstream gives no unresolved counter for this type. Check
    against prod after release.
  - `discountSetup`: the upstream activeCount (isActive and not deleted) versus our "all but cancelled" rule must be
    confirmed with the prod number after release.
  - `counterparty`: rows cannot be split by origin (erpId is mandatory on the admin mutation too), so no origin filter exists.
  - Activity keys were checked in the handlers, not samples: every `isActive` row is stored as `isActive && !isDeleted`;
    tombstones keep the row flagged. Events a handler skips (missing name/code/bik, a nameless tombstone for an
    unknown row, a deletion of an unknown row) store nothing, so they are absent from the local count exactly as
    upstream counts them only once a full event arrives; parked events (`product-photo` before its product) count
    once applied.
  - `promoRule`: counts `discount_rule` rows with an operation kind; an inactive or deleted event deletes the stored rule, so
    every stored one is active upstream.
  - Also in `NOT_COMPARABLE_STREAMS`: `counterparty-credit-balance` (folded into a counterparty column), `settlement-document` (the retention
    cleaner removes old documents, so the local count is lower by design).
  - A missing referenced entity (a `MissingReferenceError`, e.g. a contract whose counterparty is not synced) is
    classified once, generically: after the 24 h retry budget the inbox row is parked as `dependency_missing`
    instead of `failed`, is retried last in every claim (never ahead of fresh pending rows), after a delay that starts at 30 min and doubles with
    the time parked up to 24 h, and never raises the failed-inbox-rows issue. A unit test fails
    when a stream handler throws a plain `Error`, which would bypass this. Load: about 275k parked price rows
    retry at most once per 24 h at the cap (about 3 rows/s on average), and always behind fresh pending rows. While the queue stays full of fresh pending rows, parked rows are not retried at all (accepted). Config or order-stream errors (plain `MissingDependencyError`, e.g. a product VAT default not configured) stay `failed` and keep alerting.
- **Notifications**: a manual run notifies the requesting administrator only when an issue is first opened; an already open drift is updated silently and shown in the panel.
- **Failed inbox rows**: because uncompared streams cannot show count drift, each run also opens one
  `failed-inbox-rows` issue per stream (`aggregateType` `inbox-failed:<stream>`, `ourCount` = failed rows)
  while any `failed` inbox row exists, and auto-resolves it when none remain. The integration-health page
  shows a red alert and highlights the stream row.
- **Trading points without coordinates (#315)**: a `point-of-sale` event may arrive without coordinates; it is
  stored, not rejected. Each run opens one `missing-coordinates` issue (`aggregateType`
  `trading-point-no-coordinates`, `ourCount` = active points with a null latitude or longitude) and auto-resolves
  it when none remain. The admin query `tradingPointsWithoutLocation` (ManageErpIntegration) lists them for backfill.
  The stream only fills a missing or unusable location (one conditional UPDATE); it never overwrites or clears a
  location a person set.
- **Trading point ownership split (#328)**: `trading_point` is mivend's record, read by the storefront, checkout and
  the manager portal. The `point-of-sale` stream writes `trading_point_erp`, the mirror of the last state the ERP
  sent (name, address, coordinates, working hours, contact phone, activity), keyed by `erpId`. On first arrival the
  mirror seeds mivend's record (and creates it); afterwards the stream moves only `isActive` and the owning
  counterparty on mivend's record and never touches name, address, coordinates, working hours or contacts.
  `upsertTradingPoint` follows the same rule.
  The mirror also keeps the point-of-sale fields mivend does not read (region, managers, point types, product
  groups, sales channels, contact infos; soft ids, lists as JSON text) and `isDeleted` (#254). The ERP dictionary
  streams `counterparty-contact`, `counterparty-group`, `product-group`, `point-of-sale-type` and `setting` follow the
  same ownership rule in their own `*_erp` tables; none of it is replicated to branches.
- **Unread ERP fields on mivend's own records (#254)**: a few published fields have no `_erp` table of their own and
  sit as ERP-owned, readonly columns on the record they describe, written only by their stream and never by a person:
  `organization_requisites.controlsStock`, `settlement_document.accounting`, `Product` custom fields
  `erpStorageUnitId`/`erpSourceFields`, `Order` custom fields `erpAccounting`/`erpLinkedDocuments`/
  `erpShippedInSettlements`. Absent in an event stays null (or keeps the stored value where the contract says absence
  is "no information"); nothing is replicated to branches by this change. Products stored before this change have no
  storage unit until their next product event (re-export or replay), so their ratio reads as 1 until then.
- **ERP documents stored as received (#254)**: customer claims, sales corrections, order corrections, order change
  results and powers of attorney are written by their streams into `_erp` tables (`customer_claim_erp`, ... ,
  `contract_power_of_attorney_erp`) and nothing in mivend's own records changes. Links are plain ERP ids (no foreign
  keys), a missing target never blocks the event, a tombstone sets `isDeleted` and keeps the data, a newer version
  replaces the header and all lines. The tables are not replicated to branches: no branch feature reads them yet.
  Ordering: an older event redelivered after a newer one is skipped by the inbox processor for every stream (a
  stale contract event therefore cannot restore an older powers-of-attorney list), the dictionary mirrors need no
  version column of their own. A tombstone for an unknown dictionary entity stores a flagged empty row (the
  ERP did delete it); a tombstone for an unknown document stores nothing. An event without `version` is a logged
  no-op. The Kafka topics `erp.<stream>.events.v1` for all eight new streams exist on the integration broker (checked
  read-only, listing only).
- **Moderation (#328)**: a customer edit of an ERP-confirmed point (`customerOwned = false`) is stored as a
  `trading_point_change` (one pending change per point, a newer edit supersedes it) and does not touch the record
  until the approvals service decides it (approval `trading-point.change`, `docs/external-approvals.md`); there is no
  accept or reject in the portal. Approval runs the edit path with its row lock and version history, rejection leaves
  the record as it was. The
  delivery comment is the customer's own note and applies at once; points a customer created (`cust_…`) and staff
  edits apply directly. Checkout and the storefront keep reading the current record while a change is pending.
  Every committed change of a point (staff edit, accepted customer edit, customer-added point, hide/restore, active
  toggle, the customer's own delivery comment) bumps the point's `version` in the same transaction
  (`TradingPointVersionService`) and publishes one `TradingPointVersionedEvent` (point `uuid`, `version`) after commit.
  Inbound stream writes and the preferred-point choice never bump it. `erp-integration` turns the event into one
  outbound `trading-point.changed` message, see "Trading point return path (#367)".
- **Trading point return path (#367)**: on the central instance the event enqueues one outbox row of type
  `trading-point.changed` per point version, built at send time from the current record (full snapshot with contacts,
  never a delta, so quick edits collapse to the latest state; the sent `version` is the current one). Topic
  `mivend.trading-point.commands.v1`, key = point `uuid`, plain protobuf `TradingPointCommand` (envelope with `oneof command { trading_point_snapshot }`, contracts 0.90.0; no Confluent framing:
  the contract package ships no registry schema for it). Idempotency is `uuid` + `version`: a version already
  pending or published, or an older one than what is, is dropped without a row; enqueuing a newer version first skips
  the point's older rows that are still waiting. Delivery, retries and poison handling are the existing outbox
  processor's. The ERP reports its side through the normal exchange; a point leaves `tradingPointsNotConfirmedByErp`
  by the existing stream logic.
- **Counterparty ownership and return path (#368)**: same mechanism for the counterparty, one registry of versioned
  entities in `erp-integration` (trading point and counterparty share the listener, reconciler and recovery). The
  counterparty stream keeps a mirror (`counterparty_erp`), seeds `counterparty` on the first arrival and afterwards
  moves only ERP-owned fields and fills an empty owner; field authority is one table in code, see
  `counterparty-ownership.md`. Each committed change of a portal-owned field bumps `counterparty.version` and sends
  `counterparty.changed` (`mivend.counterparty.commands.v1`, key = ERP id, idempotency ERP id + version) with the
  whole record and the manager list. Drift: `counterpartiesDifferingFromErp`, `counterpartiesNotConfirmedByErp`,
  `counterpartiesWithUnlinkedManagers`.
- **Contract outbound (#469)**: `contract.changed` (`mivend.contract.commands.v1`, key = ERP id or the contract uuid before
  it exists, idempotency uuid + version) joins the same registry; credit fields are never sent. Details in
  `contract-ownership.md`.
- **Trading point drift (#328)**: `tradingPointsDifferingFromErp` lists points whose record differs from the mirror
  (expected after people edit), `tradingPointsNotConfirmedByErp` lists customer-created points the ERP never sent
  (both ManageErpIntegration). A customer-added (`cust_…`) point does not leave that list on its own, because the ERP
  assigns its own id, so the list is informational and not an alarm.
- **Location rule (#315)**: `customerAddTradingPoint`, `customerEditTradingPoint`, `upsertTradingPoint` and
  `updateTradingPointDetails` require latitude -90..90 and longitude -180..180, finite, not (0, 0). An edit cannot
  clear them, and any edit of a point stored without coordinates must supply them
  (`trading-point-location.ts`). Internal `TradingPointService.upsert` (seed, hub-branch event) is not gated.
- **Local count rules (#304)**: each local count mirrors what upstream `activeCount` includes.
  - `category`: non-root, `feedHidden = false`; a manager `isPrivate` override does not hide one.
  - `warehouse`: active warehouses plus active folder nodes (upstream counts folders, mivend skips them).
  - `price`: only entries whose product exists and is not deleted (a price may arrive before its product;
    upstream counts prices of products it holds). A residual under ~0.5% is expected.
  - `stock`: `StockLevel` rows with a received `erpAvailableQuantity`; upstream called with `excludeDeletedWarehouse`.
  - `product`: enabled products. A gap here is real: failed inbox rows (e.g. missing `defaultVatCode`).
  - `unit`: `unit_record` rows with `isDeleted = false` (prod 2026-11-01: 66448 = 66448).
  - `department`: rows with `isActive = true` (prod 2026-11-01: 123 = 123).
  - `stockOrganization`: rows with `isActive = true`. Rows keep raw product and organization ids without checking them, so no unresolved upstream row is subtracted
    (earlier +266 local-higher; closed once upstream stored them, prod 2026-11-01: 138184 = 138184).
  - `user`: `erp_user` rows with `active = true`, linked to an Administrator or not (prod 2026-11-01: 263 = 263).
  - `priceType`, `organization`: no rule needed; the 2026-10-31 prod gaps (8 vs 9, 20 vs 24) closed on their own once
    upstream's own count settled (8 = 8, 20 = 20 on re-check).
  - `price` residual (+1818 on 2026-11-01, local-higher) is upstream-side: for 229 products the base unit is missing in
    Integration Service's unit dictionary, so it relays their prices to Kafka without storing them and its `activeCount`
    omits them. mivend never received those units (no `unit` events for them). It closes when the units reach the dictionary.
  - `stock` +2 stays unexplained (timing between the upstream snapshot and the local count is the likely cause).
  - Prod measurement 2026-10-31: price count 127 ms over 317k rows, warehouse folder count 2 ms. The category count
    relies on the category handler setting `feedHidden` for a deactivated or deleted category.
  Covered by `reconciliation-local-counts.int.test.ts` (real Postgres, rows in every filtered state).
- **Two discrepancy classes only** (the summary endpoint has no per-entity diff, only aggregate
  counts): `upstream-higher` (Integration Service has more active entities than mivend — flag for
  a human to request a replay via the upstream service's own operator-only tooling) and `local-higher`
  (mivend has more than Integration Service — flag for review, never auto-deleted).
- **Where to see it**: the manager portal's Dashboard shows an "ERP reconciliation" panel listing
  open discrepancies (`ErpReconciliationPanel.vue`), gated by the `ManageErpIntegration`
  permission.
- **Automatic run**: a daily `ScheduledTask` (central hub only, only when `kafkaEnabled`) runs the
  same comparison Vendure's own `scheduledTasks` admin API can inspect/enable/disable/run-now.
- **Manual run**: the same Dashboard panel has a "Run reconciliation now" button
  (`runErpReconciliation` mutation) — calls the exact same `ReconciliationService.runComparison`
  method the scheduled task uses, immediately, for verifying a fix or checking after a known
  incident without waiting for the next nightly run.
- **Resolving a discrepancy**: `resolveErpReconciliationIssue(id, resolution)` marks it resolved
  with a required note — never auto-resolved. An open issue for the same `aggregateType` is
  updated in place on every re-detection rather than duplicated, so a persistent drift produces
  one row, not one per day.

---

### Shared filters, comparison state and self-healing (#410)

- **One filter per aggregate** (`reconciliation-filters.ts`): the local count and the summary request read the same
  definition, so both sides count the same set. `customer-order` is compared by "not deleted and not marked for
  deletion" (status, total and realization do not matter) with `excludeDeleted=true`, against the summary `count`;
  `stock` keeps `excludeDeletedWarehouse=true`. The manager screen shows the filter as a translated label keyed by aggregate type (English text lives only in code).
- **Per-kind state, stored per run** (`erp_reconciliation_state`): `in-sync`; `seeding` (our inbox for the stream is
  behind or has failed rows, the source publish queue is not empty, a signal is unknown, or the gap was just seen:
  the gap is only recorded); `converging` (the gap shrank since the previous run); `stalled` (the gap stayed equal for
  3 advancing runs with quiet signals; runs less than an hour apart do not advance). An unknown signal is unknown,
  never zero. Only `stalled` opens the drift issue and starts healing. Seeding or converging for more than 48 h
  opens a `seeding-stuck` issue.
- **Self-healing, only from `stalled`, only when upstream is higher.** The exact missing ids come from the platform
  `POST /api/reconciliation/v1/diff` (with `excludeDeleted=true` from the filter definition; our ids walked in windows of 50 000, C collation), at most 2000 ids per run,
  batches of 200 sequentially with a pause, a stop at the first failed batch, 429 retried 3 times after a pause.
  Every kind first sends one `dryRun` batch (`/replay-documents`); an answer of `republished` to a dry run
  stops with an alarm. Per id `republished | would_republish | not_found`; an unknown status or an answered id set
  that differs from the sent one stops healing. `not_found` ids are remembered (`erp_reconciliation_not_found`),
  shown as the explained gap and never asked again; `not_found` with nothing republished is an alarm. A request is
  retried only after 6 h. A real heal is judged by the first quiet comparison after it (busy signals or a too-soon run leave the verdict pending) and counts as a failed attempt unless the gap is smaller then (ids republished that create no order stay in the diff), so the same ids are not re-sent forever; the counter resets when the gap shrinks or the kind is in sync, and an alarm opens a
  `heal-alarm` issue after 3 failed attempts. Healing runs after all kinds were compared, within a 30 min budget; kinds past it wait for the next run. Extra rows on our side are never deleted.
- **A real republish needs `INTEGRATION_RECONCILIATION_HEAL_API_KEY`**, a separate key, empty by default and
  set only in the production env file (the compose passes it through): a republish re-broadcasts to every consumer of
  the shared topics. Without it a run only does the dry run and says so.
- Aggregates other than `customer-order` have no local id source yet: their healing reports `no-id-source` and the
  gap stays visible. The heal key needs only the `resync:replay` scope; the diff uses the normal key. Add an entry to `ID_SOURCES` (and a heal path for non-document kinds) in `reconciliation-local-ids.service.ts` to enable one.
- The manager screen "ERP reconciliation" shows, per kind, the state, the filter, our and upstream counts, the gap,
  the explained gap and the last healing outcome (`erpReconciliationStates`).

## What is never synced

- Admin sessions, API tokens — never leave the instance that issued them.
- Job queue state — local to each instance's own Postgres `job_record` table (since issue #128;
  no shared Redis for jobs anymore).
- Elasticsearch indexes — rebuilt independently per instance from local DB.

---

## Plugin-sync responsibilities

`plugin-sync` is the only plugin that knows about RabbitMQ and the ERP adapter.
All other plugins publish domain events via Vendure's `EventBus`.
`plugin-sync` subscribes to those events and translates them into outbox writes.

No other plugin imports from `plugin-sync` or calls RabbitMQ directly.

This still holds for the RabbitMQ/hub-branch half of `plugin-sync`'s job. The ERP-adapter half
is expected to move to a bidirectional Kafka producer/consumer targeting Integration Service
instead (see above) — when that lands, whether it stays inside `plugin-sync` or becomes its own
plugin is an open implementation question, not decided here.

---

## Cross-instance facts as independent event streams (rule #10)

A cross-instance fact about an order or proforma invoice that a **non-owning** instance can legitimately
witness (a payment, a reservation, an approval, an ERP status) is never a direct mutation of
another instance's record, and never folded into a general `*.updated` event's payload — it is
its own independent event stream. `docs/architecture.md`'s "Order as a read-model" section has
the full reasoning; this section documents the concrete payment instance of it.

**Payment facts** (`plugin-acquiring`'s `ProformaInvoice`/`PaymentAttempt`) flow in from two directions,
both landing in `plugin-acquiring`'s payment inbox rather than mutating an `ProformaInvoice` directly
from `plugin-sync`:

- **ERP → Central**: `plugin-sync`'s `ErpCallbackController` (`POST /erp/callback/payment`)
  receives a payment document ERP already posted, and publishes `ErpPaymentReportedEvent` on the
  `EventBus` — it does not call into `plugin-acquiring` directly, and does not touch RabbitMQ for
  this (no branch is involved).
- **Branch → Central**: a branch-witnessed cash payment (`recordWitnessedPayment`) travels
  through the existing `payment.recorded` outbox/RabbitMQ transport documented above (nothing new
  here — same envelope, same consumer). `CentralConsumer.handlePaymentRecorded` applies the
  payment fact as it always did, and — only when the payload carries the optional `proformaInvoiceId`/
  `outcome` fields (`PaymentRecordedPayload`, `packages/shared/src/sync.ts`) — additionally
  publishes `BranchKassaPaymentEvent` on the `EventBus`.

Both event classes live in `plugin-sync` (`erp-payment.events.ts`) and are exported from its
public `index.ts`; `plugin-acquiring`'s `PaymentEventListener` is the only subscriber, and its
only job is to durably enqueue the event (never to process it inline) — see the
external-integration-rules skill and `docs/payments.md`'s "Idempotency: three independent levels" section for the full
inbox/worker design this event stream feeds into.

## Stuck collection sweep

The scheduled recompute (`erp-integration-collection-filters-recompute`) enqueues one `apply-collection-filters` job per
tick and skips while a recent one is unsettled. It also skips while no product, variant, facet value or collection row has an
`updatedAt` after the last completed sweep (a full sweep still runs every 15 minutes, because a join-table-only edit leaves no
timestamp; prod measured a 60 s sweep every 3 minutes before this). A job left `RUNNING` by a worker restart is failed at the next tick
(`lost-sweep-recovery.ts`: `RUNNING` and started before this process, error "Lost at a worker restart"), so the sweep resumes in
minutes after a deploy. A job unsettled for 20 minutes (prod sweeps take 1-1.5 minutes, max 81 s) is a lost job of a crashed worker
and is ignored and logged as "Ignoring stale unsettled apply-collection-filters job"; the row itself stays in `job_record`.
Assumption: if two worker processes ever hold the queue together (a rollout overlap), the new one fails the old one's live sweep as lost; the old one overwrites the state when it ends, so the cost is one duplicate sweep.
Other self-guarded work needs no such step: the inbox expiry pass holds a transaction advisory lock, and its state row resumes from the cursor.

### Skipped records counted by reconciliation

For `pointOfSale` (no address), `bank` (no name or BIK) and `bankAccount` (an empty required field) the local count is
the stored active rows plus the active, non-deleted records whose latest non-superseded event was skipped as a `noop`
and that have no stored row, because Integration Service counts them. The records stay visible as source-data defects:
list the inbox rows with `outcome = 'noop'` for stream `point-of-sale`, `bank` or `bank-account` (the reason names the
missing field). A stored inactive row whose latest event is an active `noop` is not added; the bridge covers only
records that were never stored.
