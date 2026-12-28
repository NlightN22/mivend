# Integration health (dashboard page and runbook)

Dashboard page: **System -> Integration health** (permission `ManageErpIntegration`, central hub
only). Two tabs, each with a standard refresh icon above the table. Issue #195.

The manager portal shows the same data read-only under System settings (permission `ReadExchangeHealth` or
`ManageErpIntegration`, #409): Integration health, Inbox issues, Outbound problems, ERP reconciliation and Data drift
reports. Replay, dismiss, requeue and rebuild stay in the dashboard.

## Inbound tab

One row per stream. Rows are the union of the event contract (`@nlightn22/event-contracts`,
installed version shown on top), the configured Kafka topics, and anything seen in the inbox or the
lag poller, so a quiet stream still shows with zeros.

| Column                           | Meaning                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Contract / Consumed              | Stream exists in the contract / mivend consumes it (`Ignored` = deliberately not consumed, reason as tooltip) |
| Kafka lag                        | Broker-side lag at the last scheduled poll (every minute). Dash = no poll data yet, `0` = caught up. Click to expand partitions. Over 1000 is red |
| Pending / Processing             | Inbox rows already read from Kafka and committed, waiting for / being handled by the mivend worker              |
| Failed                           | Dead-lettered inbox rows, including unprocessable Kafka messages (see "Failed rows" below)                       |
| No-op (24h)                      | Messages a handler deliberately did nothing for, or applied only in part, in the last 24 h (reason as tooltip): processed with `outcome = noop`, not dropped silently |
| Oldest                           | Age of the oldest pending inbox row; growing means the worker is not keeping up                                 |

Kafka lag and inbox backlog are different numbers and are expected to disagree.

### Drift

A red row with a message appears when:

- `NOT_CONSUMED`: stream is in the contract, not consumed, not ignored. Add a handler, or add it to
  `ignored-contract-streams.ts` with a real reason.
- `NOT_IN_CONTRACT`: stream is consumed but missing from the installed contract (stale or renamed).
- `UNKNOWN_STREAM`: inbox rows or lag data exist for a stream that is in neither the contract nor config.

The same check runs in CI as a unit test (`contract-streams.test.ts`): bumping the contract package
fails the build if a new stream is neither consumed nor ignored. Contract stream names are derived
from the package's exported `*Schema` names (`stream-health.ts`, `contract-streams.ts`).

### Contract version drift

The banner compares the installed contract version with the latest published one: red when
behind, neutral when it could not be checked (no token, or registry unreachable). The lookup is
cached for one hour.

**Registry token.** Set `EVENT_CONTRACTS_REGISTRY_TOKEN` (a read-only package-registry token with
`read:packages`) in the contour's env file, e.g. `apps/server/.env.central.staging-integration`
(gitignored; template: the `.example` next to it), then restart the contour. It is read at server
start. The developer's own token for `pnpm install` lives in `~/.npmrc`; the server does not read
that file, so copy the value into the env file instead. Use a dedicated read-only token on
production, not a personal one. Without it the page still works and shows "could not be checked".
`make check-event-contracts` does the same comparison from a developer machine.

## Outbound tab

Events mivend wrote to its outbox for Integration Service, one row per registered event type
(`outbound-event-types.ts`, so a type with no events still shows, with zeros): pending, failed,
skipped, age of the oldest pending, last publish time, last publish error or skip reason. The
`published` and `resolved` statuses are not shown as columns (a published row is the healthy end
state; `resolved` is a skipped row that was rebuilt). Inbox rows have their own `replay_requested` and
`resolved` statuses, see "Replay lifecycle".

Two dashboard alerts fire on any non-zero `failed` and any non-zero `skipped`.

### Inbound errors from other consumers

The Inbox issues list merges ERP inbox rows with rows of registered providers (`inbound-error-provider.ts` in
`shared`); approval results the parser rejected in the last 7 days appear with source `approvals`, read only. Each
source returns at most skip+take rows and the page is cut after a JS sort, so sorting by stream, entity or status
can repeat or skip a row at a page edge; the default sort (updatedAt) is the reliable one. Sorting by attempts
and first failure is not offered because not every source has them. An alert fires on any rejected approval result in the window.

### Outbound schemas (issue #203)

`order.submitted` is currently the only outbound event. It is owned by mivend: mivend writes and
changes its schema and submits it to the shared package repository, and the receiving side reviews
and releases it. One shared package, `@nlightn22/event-contracts`, carries both directions
(producer-owned events). Compatible changes (a new optional field, a new event type) are made by
the owner alone; breaking changes need the consumer's agreement and a version bump.

- **Where the schema comes from.** If the installed package exports `ORDER_SUBMITTED_JSON_SCHEMA`,
  mivend reads it from the package; otherwise it uses the local copy
  (`erp-integration/src/schemas/order-submitted.schema.ts`). The Outbound tab's **Schema** column
  shows which: `Contract` (package) or `Local copy` (not yet from the shared package). The local
  copy is a fallback for an installed package version that does not export the schema. State at the
  time of writing: the installed package (0.56.0) exports it, so the column shows `Contract`.
- **Registry compatibility.** The subject `order.submitted-value` is explicitly `FORWARD`. The
  registry default (`BACKWARD`) rejected every publish with a 409 once an optional field was added.
- **The wire format is part of the contract:** Confluent wire format (magic byte, schema id, JSON
  payload). A receiver that parses plain JSON drops such messages; the receiving side fixes this
  (and keeps unparsable messages durably). Until that fix is deployed, a successful publish on
  mivend's side does not prove the receiver processed the event.
- The Schema column is the only schema-drift indicator planned for this page.

`trading-point.changed` (#367) is the second outbound record family: the whole current trading point, sent as
plain protobuf `TradingPointCommand` to `mivend.trading-point.commands.v1` (key = point `uuid`), so the Schema column
shows `Contract` and no registry subject exists for it. Idempotency is `uuid` + `version` (a repeat or older
version is dropped without a row, an older waiting row is skipped as "superseded by version N"); recovery treats a
skipped row as already sent only when a pending or published row of that point has the same or a higher version.
The scheduled task `erp-integration-versioned-entity-reconciler` re-drives a trading point or counterparty version that has no outbox row.

`counterparty.changed` (#368) is the third: the whole portal-owned counterparty record with the manager list, plain protobuf
`CounterpartyCommand` to `mivend.counterparty.commands.v1` (key = ERP id), idempotent by ERP id + version, same recovery
rules as the trading point. It appears in `integrationOutboxHealth` next to the other types.

`contract.changed` (#469) is the fourth: the whole portal-owned contract record, plain protobuf `ContractCommand` to
`mivend.contract.commands.v1` (key = ERP id, the contract uuid until the ERP issues one), idempotent by uuid + version,
same recovery rules; see `contract-ownership.md`.

### Order check counters (#237)

Query `orderCheckHealth` (permission `ManageErpIntegration`): one row per ERP-requirement check code and reason
over non-cancelled orders with a stored failing finding, `{ checkCode, reason, orderCount, staleOrderCount }`
(`staleOrderCount` = orders whose stored result needs a recompute). Codes and reasons:
`docs/order-contracts.md` "ERP-mandated order controls". Orders are listed with the order list filter
`hasCheckFindings` (custom field on `Order`).

### Inbox claim order (#398)

- The Integration Service publishes the dependency level of every stream at `GET /api/ops/v1/exchange-priorities`
  (ops key; `?hash=<url-encoded hash>` returns 304 when unchanged). `ExchangePrioritiesService` caches the table in
  memory and re-reads it on the exchange-health poll interval; a failed or malformed read keeps the last good table
  and logs a warning. Items without an `eventStream` are ignored. An inbox stream takes the level of the item whose
  `eventStream` has its name; the one alias (`order-changed` takes the level of `order`) is declared next to the
  routes in `order-events-message.ts`.
- `claimBatch` takes pending and stale rows by (level, eligibility time). A stream absent from the table is claimed
  after every listed level. With no table yet (never fetched) the order is the old FIFO by eligibility time.
- A quarter of every batch (`PARKED_SHARE_DENOMINATOR`) is reserved for due `dependency_missing` rows, also taken in
  level order, so a parked row does not wait for the whole pending backlog. Slots one side does not use go to the other.
- A quarter of every batch (`AGED_SHARE_DENOMINATOR`) is taken oldest-first across all levels and unlisted streams, for
  pending rows eligible for more than `AGED_AFTER_MS` (10 min), so a refilled lower level cannot starve a higher one.
- Callers pass a stream list; the unfiltered claim (no list) scans the table and exists for tests only.
- The candidate queries lock the rows they return (`FOR UPDATE OF e SKIP LOCKED`) inside the claim transaction, so concurrent
  claimers take disjoint rows instead of all picking the same first rows (#458). Each query locks only what the merge can
  use: the batch for pending and stale rows, the aged share for aged rows, the reserve (or the slots left free) for parked
  rows; at most about one and a half batches are locked per claim, and the extra rows are released at commit. Every stream
  branch reads a pool eight times the batch, so one hot stream serves about five concurrent claimers of a full batch; more
  streams raise that.
- A parked row is not released early when its parent arrives: it waits for its own retry timer (at most 30 min
  after the first 24 h), now with a guaranteed share of each batch.

## External approvals section (#425)

The integration health page ends with "External approvals": requests sent to the external approvals service versus
results received, the oldest waiting request and a capped list of problems (failed sends, long waits, orders needing a
manager decision). `foreign` results are informational and never an error. Details: `docs/external-approvals.md`.

## Failed rows: what they are and what to do

### Inbound (`integration_inbox_event`, status `failed`)

- Every handler error retries with exponential backoff (30 s base, capped at 30 min, +-20% jitter).
  A row is dead-lettered (`failed`) only when 24 h have passed since its first failure.
- A row that fails because a referenced entity has not arrived (`MissingReferenceError`, e.g. a contract whose
  counterparty is unknown) is not dead-lettered: after 24 h it is parked as `dependency_missing`, claimed again every
  30 min and processed once the entity exists. It is not an alert and opens no `failed-inbox-rows` issue; the
  Inbound tab shows its count per stream as a muted badge under Failed, and **Inbox issues** lists it with the
  status filter `dependency missing`. Replay and the issue resolver work only for `failed` rows; a parked row waits for its timer. Only references to other synced entities are parked; config problems and the order streams (plain `MissingDependencyError`) still fail and alert. Upstream counts these as unresolved rows, which reconciliation subtracts.
- A `failed` row is never retried automatically and is never purged: it stays until someone acts.
  Retention tombstones (payload `{}`) superseded `processed` rows and, once a row is older than the horizon
  (`INBOX_DEDUP_HORIZON_DAYS`, 2; #401), also the newest processed row of every stream whose payload nobody reads. The
  row itself (stream, entity id, version, status, outcome, dedup keys) stays, so it is still the dedup key and the
  version reference: a redelivered older event is enqueued again but ends `superseded` by the version check, which
  reads only stream, entity id, version and status. Streams listed in `LATEST_PAYLOAD_STREAMS`
  (`reconciled-streams.ts`: `point-of-sale`, `bank`, `bank-account`, `warehouse`) keep the payload of their newest row,
  because the standing-count queries (`reconciliation-local-counts.service.ts`) and `warehouse-tombstone.query.ts`
  read it; add a stream there when a new query reads inbox payloads. Replay asks the ERP to re-publish and never
  reads a stored payload, so an emptied row is harmless. Tombstoned rows older than the horizon are deleted by the
  same task (`IntegrationInboxExpiryService`, #343) when another processed row of the entity has a newer version
  (equal versions: the higher id), so the newest version is never deleted, emptied or not. Table size stays bounded by
  entities + 2 days of events, except the version-guarded document streams (`VERSION_GUARDED_STREAMS`: sales-chain
  documents, claims, corrections, settlement documents, discount and retro-bonus streams, #414): their target rejects a
  version not newer than the stored one, so the newest tombstoned row goes too after `INBOX_FLOOR_RETENTION_DAYS` (30).
  After the floor row is gone, a redelivery of the same event is processed again and ends `noop` ("version not newer
  than stored"); it shows in the 24 h noop summary and the issues list and is not a fault. For these streams an admin Replay of an event the target already holds also ends `noop`
  (a version not newer than stored is ignored, equal included), so a replay does not repair their data. A slice cancelled by the 30 s
  statement timeout keeps the cursor, so the next tick retries from there, not from the start; a pass longer than 6 h
  logs a warning (`Inbox expiry pass finished ... over the lag budget`). The order streams (`order-changed`, `order-state`) are in that list too: the order stores the source version of
  the newest event of each stream (`erpChangedVersion`, `erpStateVersion`, `OrderEventVersionService`), a strictly older
  delivery is ignored (an equal one is applied again), and the expiry statement copies a floor row's version into the
  order in the same statement that deletes the row. State streams (price, stock, offer, product and the like) keep the newest row. A full pass reads every row older than the horizon
  (about 80 s on 4.4M rows, about 30 min of one core on 8M rows: prod measured 18 s of every minute of database time while a pass ran, the plan is index-driven and sound), so a new pass starts at most once a day (decision, #343, interval raised from an hour when the table passed 8M rows; one pass deletes under a thousand rows); a part-way pass
  resumes on the next tick, also after a restart: its position is kept in `integration_inbox_expiry_state`. A partial index on tombstones would make it proportional to the tombstones; not added.
- One-time reclaim after the first purge (#343): the file keeps its size until rewritten. Let the nightly job do it: after a fresh `make prod-backup` and a `df` check (new table file plus WAL needs about
  the table plus its indexes free) set `MAINTENANCE_FULL_TABLES=integration_inbox_event` for one night (docs/deployment.md "Nightly maintenance"; ACCESS EXCLUSIVE lock, the server's health queries wait too, so it runs under `lock_timeout` and skips the night when the table is busy), then empty the variable and watch `pg_total_relation_size('integration_inbox_event')`.
- Any stream with a `failed` row raises a red alert on the Inbound tab, highlights the stream row, and opens a
  `failed-inbox-rows` issue in the reconciliation list (nightly run, #305); it clears when no failed row remains.
- Look at them on the page **System -> Inbox issues** (also reached by clicking the Failed or No-op
  number in the Inbound table, which opens the list pre-filtered by stream): stream, entity id with
  a copy button, attempts, first failure, last error, plus search by entity id and sorting. Payloads are never
  shown. SQL fallback: `SELECT stream, entity_id, attempts, first_failed_at, last_error FROM
  integration_inbox_event WHERE status = 'failed' ORDER BY updated_at DESC`, or the admin GraphQL
  query `failedIntegrationInboxEvents` (needs `ManageAccessControl`).
- Triage by `last_error`:
  - missing dependency (parent entity never arrived): usually fixes itself once the parent is
    replayed; replay the failed entity afterwards;
  - handler bug or contract mismatch: needs a developer fix, then replay;
  - external resource (for example an expired photo download link): replay.
- Recovery is a replay through Integration Service (`POST /api/resync/v1/replay`, see
  `docs/ai/erp-streams-map.md`); the entity arrives as a new event. The **Replay** button on the
  Inbox issues page (needs `RecoverIntegrationEvents`) does it for one row and moves it to
  `replay_requested` (see "Replay lifecycle" below); it is shown only for streams that map onto an Integration Service aggregate type
  (`stream-aggregate-type.ts`; `vat-rate` is excluded: Integration Service generates it itself).
  `NOT_FOUND` or a failed call means Integration Service did not accept the replay: the row stays
  `failed` with `replay did not resolve: ...` in `last_error`.
  Photos also have a built-in automatic recovery.
- Sysadmin: do not edit the table. Report stream, entity id and `last_error` to a developer.

#### Replay lifecycle (`failed` -> `replay_requested` -> `resolved`)

Accepting a replay request proves nothing about the data, so the row is not closed by it:

1. **Replay** claims the row atomically (`failed` -> `replay_requested`, `replay_requested_at` set)
   and only then asks Integration Service, so two clicks ask once. If the request is not accepted
   the row goes back to `failed`. A `replay_requested` row cannot be replayed again.
2. The replayed entity arrives as a new inbox row. In the same SQL statement that marks that row
   `processed` (`IntegrationInboxService.markProcessed`), every `replay_requested` row of the same
   stream and entity requested before the new row was created becomes `resolved`. Any recorded
   processed outcome closes it: `applied`, `superseded`, and a reasoned `noop` (a noop is a
   deliberate, documented result for the replayed event, for example a tombstone for a row mivend
   never had; a retrying event is not processed yet and does not close it).
3. The row goes back to `failed` (annotated `replay did not resolve: <reason>`) when the replayed
   event is dead-lettered (same hook in `markFailed`), or via the sweep task
   `erp-integration-inbox-replay-sweep` (every 5 min) when the newer event already ended `failed`,
   or when no newer event is pending/processing after `REPLAY_WAIT_TIMEOUT_MS` (1 h). While the new
   event is still retrying the row keeps waiting.
4. Every transition is one conditional UPDATE on `status = 'replay_requested'`, so the sweep and the
   processor racing for a row produce exactly one terminal state.

The same sweep also closes a `failed` row (`resolved`, reason in `outcome_reason`) once a later received row of the
same stream and entity was `applied` with the same or a newer version: the target already holds newer data, so there is
nothing to recover. A `noop`, a `superseded` row or an older applied version does not close it. Up to 1000 per run.

The Inbound table shows the red Failed badge for open failed rows and, next to it, a muted badge
with a refresh icon for `replay_requested` rows (tooltip "replay requested, waiting for the entity
to be processed"); both link to the Inbox issues list filtered by that status.

### Unprocessable Kafka messages

A message with no value, undecodable bytes, or no `entityId`/`eventId` cannot be retried into
validity. The consumer writes it to the inbox as a `failed` row (reason in `last_error`, raw
payload kept, synthetic ids `rejected@<partition>:<offset>` so a redelivery of the same offset is a
no-op) and then commits the offset. It shows in the Failed count and is never claimed for
processing. If the write itself fails the consumer rethrows, the offset is not committed and the
message is redelivered, so nothing is lost silently. Triage like any other failed row; there is
usually nothing to replay, the fix is on the producer side.

### Inbound outcomes (`outcome`, `outcome_reason`)

Every handler returns an outcome on every path (`apply()` returns `Promise<InboundOutcome>`; a bare
`return` does not compile). `inboundApplied()` is stored as `applied`; `inboundNoop(reason)` as
`noop`. `noop` covers two cases, always with a reason: nothing was applied (a tombstone for a row
mivend never had, a missing required field, no target mapping yet), or the message was applied
except for a deliberately skipped part (for example order lines without a `productId`). A row
whose version is older than one already processed is stored as `superseded`. Rows processed before
the column existed have `outcome = null`.
A stream with a high No-op (24h) count is dropping data and needs a look at the reason. A
`counterparty` no-op about the manager and a `product` no-op about its unit are not data loss: both are
soft links, the entity itself was applied. The manager id may reference a user group that is never
published (assignment stays empty); a missing unit is filled in when the unit arrives. The Inbound
tab shows "N of M variants reference a unit that has not arrived" (`variantUnitHealth`).
Escalating "missing required field" no-ops to `failed` (dead-letter) is a per-stream decision
left open.

### Outbound (`integration_outbox`)

Statuses: `pending`, `published`, `failed` (publish gave up), `skipped` (event could not be
built), `resolved` (a skipped row whose event was rebuilt).


- Publish failures retry with the same policy as the inbox (`computeRetryBackoffMs`,
  `RETRY_BACKOFF_*` constants): exponential backoff (30 s base, 30 min cap, +-20% jitter),
  dead-lettered (`failed`) only 24 h after the first failure, so a broker outage does not drop
  events. `failed` is terminal until requeued. The old `maxRetry` option (5 attempts) no longer
  exists.
- The sweep takes each due row under `FOR UPDATE SKIP LOCKED` in its own short transaction and
  publishes while holding that lock on purpose (serialized per row): two sweeps never publish the
  same row, and a requeue waits for the sweep instead of being overwritten.
- Requeue: admin mutation `requeueFailedIntegrationOutbox(ids)` (1 to 500 numeric ids; needs
  `RecoverIntegrationEvents`) returns failed rows to `pending` with a fresh retry state. Safe: the receiver
  deduplicates by `event_id` (see "Receiver deduplication" below); a requeued row keeps its
  `event_id`.
- Skipped: the event could not be built (for example a line has no `organizationId`); the row
  holds the subject (`orderId`, `orderCode`) and the reason. After fixing the cause, call
  `rebuildSkippedIntegrationOutbox(id)` (needs `RecoverIntegrationEvents`): it rebuilds from the
  order, queues the event and marks the skipped row `resolved`. Result enum `RebuildSkippedOutcome`:
  `QUEUED`; `STILL_SKIPPED` (reason updated, also when the builder threw: the error is recorded on
  the row and rethrown); `ALREADY_SENT` (a pending/published row already carries the same subject,
  matched by the registry's `subjectKey`, `orderId` for `order.submitted`).
- A send held by an order check policy (`pre-send-to-erp`, #237) is a `skipped` row with the reason
  "held by an order check policy (pre-send-to-erp)"; a staff confirmation or a policy change away
  from `hold` rebuilds it automatically, and a 5-minute sweep retries it (so it also leaves the hold when the
  cause disappears with new data); the manual Rebuild also works. Held rows are counted separately
  (`held`, "Sends held by policy" on the Outbound tab and a warning alert) and not in `skipped`; the per-event-type table has a neutral "Held" column and its "Last error / skip reason" never shows the held reason.
- **System -> Outbound problems** lists failed and skipped outbox rows (event type, subject id such
  as the order id, status, retries, last error); the Failed and Skipped numbers of the Outbound tab
  link to it pre-filtered. **Requeue** (failed rows) and **Rebuild** (skipped rows) call the
  mutations above and are shown only with `RecoverIntegrationEvents`. Raw payloads are never shown.
- Sysadmin: the alerts fire on any `failed` or `skipped`; report event type and reason to a
  developer.

### Receiver deduplication (verified in the Integration Service source, read-only)

- The order-submitted consumer inserts the message into its inbox with the unique key
  (source system, entity type, `entityId` = mivend's `eventId` from the payload, constant version)
  and `ON CONFLICT DO NOTHING`; the command built from it reuses the same `eventId` under a second
  unique key. A redelivered or requeued event with the same `event_id` is a no-op on both layers.
- It does not deduplicate by order: a new event id for the same order is a new command. This is why
  rebuilding a `skipped` order checks for an existing event by `orderId` first and why a human must
  never create a second event for an order that was already sent.
- Producer side: the Kafka message key is the `event_id`, the producer is idempotent.
- Not verified: only the repository source and a local build were read, not the deployed instance.
  The consumer parses the raw message as JSON, while mivend sends the Confluent wire format (magic
  byte + schema id + JSON); the source shows no step that strips that header. Check on the real
  instance that `order.submitted` is actually accepted before relying on delivery (an unparsable
  message is logged and skipped there without a record).

## Problem list filters (#416)

The inbox `stream` and the outbox `eventType` filters are pickers (is one of / is not one of). The lookup
`integrationEventFilterSuggestions(list, prefix)` answers from the code registries (`ALL_INBOUND_STREAMS`,
`OUTBOUND_EVENT_TYPES`), language-forgiving and best match first, so it never reads the large inbox table. Deep links
from the health cards carry `stream:in:<name>` and `eventType:in:<name>`.

## Principles (apply to every inbound and outbound integration flow)

1. **mivend data is the source of truth.** A failure to deliver an event to the external system is
   a delay, not a data loss: the order, reservation or payload stays in mivend.
2. **Two stages, two failure kinds.** Outbound: (a) building and recording the event
   (`pending`/`skipped`), (b) publishing it (`published`/`failed`). A skip happens in (a) and
   leaves a `skipped` row; a `failed` row happens in (b) after 24 h of retries.
3. **No silent drops.** Every event ends in a recorded state with a reason: outbound
   `pending | published | failed | skipped`; inbound `processed` (outcome `applied`, `noop` with a
   reason, or `superseded`), `retrying` or `failed` (including unprocessable Kafka messages). A bare
   `return` that only logs is a defect; for inbound handlers it does not compile.
4. **Every non-success state is retryable.** `failed` returns to `pending`; `skipped` is rebuilt
   from the source data once the cause is fixed. Retrying a `failed` row keeps its `event_id`, so
   the receiver's dedup makes it safe; a rebuilt `skipped` order gets new event ids, so mivend
   itself must refuse to rebuild an order that already has an event (`ALREADY_SENT`).
5. **Everything is visible.** The Integration health page shows all states; a non-zero `failed` or
   `skipped` is alertable.
6. **Enforced by structure, not by discipline.** The outbound gateway and the typed inbound
   outcome own all recording; a type registry feeds the page; a lint rule forbids direct outbox
   writes and direct Kafka publishing outside the gateway; a test per skip path proves a record is
   left. Guidance lives in the `external-integration-rules` skill and `docs/testing-patterns.md`
   ("Silent drop").

## Architecture (issue #200)

- **Outbound gateway** (`outbound-gateway.ts`): the only place outbound events are recorded. A
  producer calls `enqueue({ eventType, subject, build })`; `build` returns `outboundSend(events)`
  or `outboundSkip(reason)` (nothing-to-send is not expressible). Pending rows are written in one
  transaction; a skip leaves a `skipped` row with the reason. A skip recorded inside a caller's
  transaction commits or rolls back with it (the business write it describes goes the same way). A
  builder error is recorded on its own connection, so the `skipped` row survives the caller's
  rollback, and is then rethrown.
  `order.submitted` is the first producer (`order-submitted.builder.ts`); an order is sent whole
  or skipped whole.
- **Registry** (`outbound-event-types.ts`): every outbound type; `Record<OutboundEventType, ...>`
  maps (schemas, rebuilders) fail to compile until a new type is filled in.
- **Lint** (`eslint-rules/no-direct-outbound.js`, namespace `outbound/`, tests in
  `eslint-rules/__tests__`): an error to reference `IntegrationOutboxService`,
  `KafkaProducerService` or `IntegrationOutboxEntry` (named, default or namespace import, re-export,
  dynamic `import()`, `require`, by file path or through `@mivend/plugin-erp-integration`), or to
  write `INSERT INTO` / `UPDATE` / `DELETE FROM integration_outbox` in a string. Exempt: the
  gateway, the outbox services, the plugin module, tests and migrations. Not covered: a table name
  assembled at runtime. The three classes are no longer exported from the package index.
- **Inbound**: the inbox row is the record; `apply()` returns an `InboundOutcome` on every path and
  the processor stores it (see "Inbound outcomes"). Early returns in `onApplicationBootstrap`
  guards (`instanceType !== 'central'`, Kafka disabled) are configuration, not event drops, and are
  exempt from the "every early return records an outcome" audit rule.
- **Tests**: "Silent drop" pattern in `docs/testing-patterns.md`; examples
  `outbound-gateway.int.test.ts`, `outbox-recovery.int.test.ts`,
  `integration-inbox-processor.int.test.ts`.

Known gaps: the outbox event is still written on `OrderReservedEvent` (after the reservation
committed), not in the order's own transaction; a crash between the two is repaired by
`OrderSubmittedReconciler` (10-minute sweep: reserved, non-external, non-cancelled orders with no
`order.confirmed` row at all are re-driven through the same locked enqueue). Inbound "missing
required field" no-ops are recorded but not dead-lettered. `plugin-sync`'s own hub-to-branch
outbox is not covered. Drill-down pages for failed/skipped rows, Replay and Requeue buttons are a
separate follow-up.

## Problem lists on large tables (issue #413)

- The inbox problem list (`failed` / `dependency_missing` / `replay_requested` rows plus no-op rows) and the
  outbox problem list read through partial indexes that match their predicate and default sort
  (`integration_inbox_event_problem`, `integration_inbox_event_problem_status`, `integration_outbox_problem`);
  the per-stream backlog summary reads `integration_inbox_event_backlog` index-only. The int test
  `integration-event-list-paging.int.test.ts` asserts through `EXPLAIN` that none of them seq-scans the table.
- `totalItems` of both lists stops at `CAPPED_COUNT_CEILING` (10,000) and `totalItemsCapped: true` says "at least
  this many". A page offset past the ceiling fails with `QUERY_TOO_LARGE`; narrow the filters instead.
- Free-text search on `entityId` and sorts other than the default scan the partial index's rows (the problem set,
  not the whole table).
- The Vendure Dashboard ListPage cannot show an "at least" marker, so its problem lists show 10000 without a '+' when capped (known limitation; the manager portal shows the note and the chip '+').

## Attention thresholds are rows (#525)

What counts as a stuck exchange row is data, not code: table `exchange_attention_rule` (`code`, `value`), seeded by the migration, read per request by `ExchangeAttentionRuleService`. A missing row falls back to the seeded value so a health read never fails.

| Code | Seed | Used by |
| --- | --- | --- |
| `outbox.pending-older-than-minutes` | 30 | outbox row pending longer than this is stuck |
| `outbox.retries-above` | 5 | outbox row pending with more retries is stuck |
| `inbox.pending-older-than-minutes` | 30 | inbox stream with a pending row older than this needs attention |
| `unsent.failed-older-than-minutes` | 30 | portal order with a failed reservation and no `order.confirmed` |
| `unsent.waiting-older-than-minutes` | 480 | portal order waiting for the manager and no `order.confirmed` |

Read: admin query `exchangeAttentionRules`. Change: mutation `setExchangeAttentionRule(code, value)` (whole number 1 to 100000, needs `ManageErpIntegration`); the next health read, the dashboard flag and the 10-minute stuck-rows task use the new value. A failed outbox row is always stuck, whatever the thresholds say.
