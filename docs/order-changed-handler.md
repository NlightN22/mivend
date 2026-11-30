# order-changed handler notes

Handler: `packages/plugins/erp-integration/src/handlers/order-changed.handler.ts` (issues #110, #72, #215).

## What it does

- Applies the `erp.order.events.v1` event of type `changed`. It reports the order's CURRENT state and fires
  repeatedly over its life (a snapshot, not a diff, like every other stream in this plugin).
- The handler only decodes the payload and resolves each line's ERP `productId` to a Vendure variant id. Order
  correlation, status/contract persistence and the release/quantity-match decision live in
  `ReservationWriteOffSyncService.handleOrderChanged` (reservation plugin).
- An order with no `orderUuid` and no local match becomes an external order (#215, see `order-contracts.md`).
- A delivery whose `version` is older than `erpChangedVersion` on the order is ignored (noop, #414); `order-state` does the
  same with `erpStateVersion`. An equal version is applied again, so an admin replay still repairs an order.
- `isDeleted` is a legitimate no-op here, not a missing-dependency retry. `=== true` is correct for both the old
  plain bool and the current `optional bool` shape.

## Status

- `status_code` (field 38, sp#200) is the ERP-computed status and the only status input. The facts `hasOrder`,
  `hasRealization`, `markedForDeletion`, `inDelivery`, `delivered` stay on the contract for other consumers and are not read.
- A code that is absent from the order status dictionary throws `MissingDependencyError`. There is no special
  case for any code (including `CANCELLED`): the dictionary is data and mivend's own rows are provisioned at boot.
- Retry is bounded by the shared inbox policy (#145): backoff per attempt, and the row is dead-lettered to
  `failed` after 24 hours from its first failure. Failed rows are what the Integration health page and its
  alert count, and they can be replayed or dismissed (#212). Other events are not blocked meanwhile.
- The ERP time of a status change is `updated_at` (fallback `occurred_at`); stored as `occurredAt` for external orders. Mivend orders still use the write time (reservation plugin follow-up).
- The order's `erpStatusAt` custom field takes the same event time (write time only when the event has none).
  History is listed by `occurredAt`, but `previousStatus` is the status written just before in write (id) order, so
  an out-of-order event shows a previous status that is newer in time.
- `documentNumber` (15) refreshes `erpRegistrationDocumentNumber`; stale events are dropped upstream by the inbox
  version check.

- `is_posted` (OrderChanged 41, OrderState 17) on an external order is kept in `erpIsPosted`. `false` stores the
  current status in `erpStatusBeforeUnposted` and sets the dictionary's `cancelled` status; a later `true` restores
  that status (the event's status, then the default, when none was saved) and clears the saved one. Repeats change
  nothing. A genuine ERP cancel (the event itself derives `cancelled`) clears `erpIsPosted` and the saved status, so a later
  `true` alone does not restore it, and a cancelled order with `erpIsPosted` not false is never marked not posted. It is
  reopened only by a posted sale: a later event whose derived status is `shipped` or `delivered` (and not unposted, not
  deletion-marked) moves the order to that status; any other status leaves it cancelled. Absent changes nothing; mivend orders are not affected. An empty `customerId` means no counterparty.

- `marked_for_deletion` (OrderChanged 18; the contract has no `is_deletion_marked` here) on an external order acts
  like not posted: the order is cancelled, the status held before is remembered and restored when the mark is
  removed, a genuine ERP cancel is reopened only by a shipped or delivered status. The last received value is kept in `erpMarkedForDeletion`, and while it
  is true a posted event without a mark of its own (order state) does not reopen the order. An unknown marked order is
  created cancelled, unless its order date is already older than the retention window below: then it is not created
  and the event is a no-op with that reason (the cleaner would remove it anyway). These skipped events end with outcome `noop`,
  so a re-seed of old orders shows thousands of them in the 24 h no-op summary and in the inbox problems list: that is intended;
  an absent order date creates it, a
  stored order keeps the behaviour above (#411). `is_deleted` is true only for a really vanished row and stays a no-op. Mivend orders are not
  affected.
- Retention: the scheduled task `external-order-retention` removes external orders with `erpMarkedForDeletion = true`
  whose order date is older than the window set in the admin dashboard (global setting
  `externalOrderRetentionMonths`, default 12; the intake check reuses the same clamped reader and the same cut,
  `orderPlacedAt` before now minus the window), never one with an open payment attempt, open proforma invoice or a
  payment. Bounded per run, each delete re-checks the predicate under the order lock. No marker is kept: the newest
  processed inbox version of the entity stays, so a late older version is dropped as stale.
- `SalesCorrectionChanged` and `OrderCorrectionChanged` count only with `is_posted` true and `is_deletion_marked` not
  true; otherwise the version is stored as removed (a newer posted version brings it back). `CustomerClaimChanged` is
  stored as received and is not filtered (#411). The #410 reconciliation predicate for customer orders is: not a
  vanished row and `erpMarkedForDeletion` is not true.

- Retention leaves rows that hold the order id as a string (notifications, documents, order line changes, reservation
  shortfall and check-failure rows) on purpose: they are harmless because every reader joins them to the order.
- The order version fields leave with the order. After the inbox floor window (30 days) a replay of an order the retention
  already removed is no longer dropped as stale: it creates the external order again and the next sweep removes it.
- The version guard adds one advisory lock, a SELECT and an UPDATE of the order row per applied event; take a dated
  rows-per-second reading on the first bulk re-send and compare it with the earlier one.

## Deliberately not consumed

- Per-line `appliedDiscountAmount` / `priceTypeId` and `comment`: no feature reads them yet (#101/#108).
- Header `customerId` / `organizationId` / `warehouseId` for mivend orders: they are known locally from the Order.
  For an external order `customerId` is the counterparty. Per-line `quantity` (ordered, as opposed to
  `reservedQuantity`) has no consumer; only `reservedQuantity` feeds reservation tracking.

## Field presence

- `reservedQuantity` is a plain proto3 double: absent means 0 (a zeroed line), not malformed. Only an empty
  `productId` is a malformed line.
- `contractId`, `orderUuid`, `documentNumber`, `status_code` are `optional`: absent means not sent.
- An unresolved variant for a mivend order retries as a missing dependency (product stream not consumed yet).
  An unknown unit is read as the base unit, never retried.
