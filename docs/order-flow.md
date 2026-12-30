# Order flow: placement → reservation → confirmation

This document exists because a live incident showed the manager portal had no shared
understanding of what "order confirmation" means, and no design doc described the order
lifecycle end to end. It captures what's actually implemented today, researched industry
patterns, and the target architecture agreed with the client before implementing a
role-specific "orders awaiting confirmation" view for Manager/Operator (see the
manager-portal-rules skill).

**Status: stages 1–6 implemented and verified (`make lint`/`make test`/plugin builds/integration
tests all green). Only stage 7 (deliberately deferred, no target date) remains.** See
"Progress" below for what each stage actually built.

**Progress**: stages 1–2 of "Implementation order" are done — `Reservation` entity carries
`stockLocationId`/`reservationGeneration`/`creationMethod`/`confirmedByAdministratorId`, a
partial unique index enforces at most one active reservation per order line + stock location,
`Order.customFields.reservationState` exists, and `ReservationService.reserveOrder()` is the
single concurrency-safe (`StockLevel` row locking), idempotent entry point that reserves what is free (#437);
`confirmOrder()` is now a thin wrapper over it.

Stage 3 is also done — `ConfirmOrder` permission (covers confirm + release, granted to
operator/manager/general-director), an `OrderPlacedEvent` subscriber sets
`reservationState = AWAITING_CONFIRMATION` for non-prepaid orders (via the new
`PaymentMethod.customFields.paymentClassification`, pulled forward from stage 4 since it was
needed for correct eligibility), `expireDueReservations()` now also returns an order to
`AWAITING_CONFIRMATION` on expiry (a real gap found during this stage — it previously only
flipped `Reservation.status`), and the manager portal's `OrdersPage.vue` got a new "Awaiting
confirmation" chip plus a first, reusable URL-sync composable
(`packages/manager/src/composables/useUrlSyncedState.ts`) retrofitting the whole page per
the manager-portal-rules skill. `ReservationPanel.vue`'s confirm/release buttons are now
gated on the `ConfirmOrder` permission in the UI too.

Stage 4 is also done (superseded since: the per-method TTL override and `paymentClassification` were replaced by the
placement route, durations are in `docs/reservation-policy.md`). Prepaid
reservations that expire without release are never silently freed — flagged once via
`Reservation.interventionFlaggedAt` + `Logger.warn` (a real notifications surface is tracked as
[#42](https://github.com/NlightN22/mivend/issues/42), not built here).

Stages 5–6 are also done:

- **ERP outbox** — `plugin-reservation` publishes `ReservationConfirmedEvent`/
  `ReservationReleasedEvent` (never touches RabbitMQ/outbox directly, per the
  internal-sync-rules skill's ownership rule); a new `ReservationConsumer` in `plugin-sync`
  writes `reservation.created`/
  `reservation.released` to `sync_outbox` (`target: 'erp'`), keyed by `Reservation`'s
  `erpOperationId`/`erpReleaseOperationId` (two distinct stable ids — reusing one across both
  commands would collide on `sync_outbox`'s unique `eventId`). `packages/shared/src/sync.ts`'s
  `ReservationCreatedPayload`/`ReservationReleasedPayload` gained `orderCode` so ERP can
  correlate the command with its own document. Inbound: the ERP's existing
  `POST /erp/callback/order-status` → `ErpOrderStatusEvent` is now also consumed by
  `plugin-reservation` — `RESERVED`/`CONFIRMED` sets `Reservation.erpConfirmedAt`;
  `CANCELLED` releases the local hold (the ERP wins conflicts, per this project's explicit
  decision). **Deliberately does NOT release on RESERVED/CONFIRMED/SHIPPED/DELIVERED** (tried
  and reverted same-day, issue #72, 2026-09-05) — those are bare status labels with no reliable
  guarantee the ERP has actually written off physical stock yet; releasing on an unverified status
  reopens an oversell window with no backstop (issue #73 isn't built). The real release trigger
  needs `erp.order.events.v1` (type `registration-result`)'s per-line `reservedLines` (not
  consumed yet — issue #72/#74), which is emitted as a direct, same-transaction consequence of
  ERP actually posting the document. Filed [#43](https://github.com/NlightN22/mivend/issues/43) — the general gap that
  most other `SyncEventSchema` event types still have no real outbound producer
  (`order.consumer.ts`'s `OrderReadyForErpEvent` handler is still a stub); this round only
  fixes it for reservations, as a template.
- **MOQ** — new `packages/plugins/moq` (`ProductVariant.customFields.multiplicity`, populated
  from the ERP via the product stream handler) enforces pack-size via Vendure's own
  `OrderInterceptor` extension point (`willAddItemToOrder`/`willAdjustOrderLine`) — covers the
  shop API and the admin draft-order flow in one hook. `reserveOrder()` re-validates the same
  rule as defense in depth. The manager portal's Catalog table still shows a hardcoded `1` for
  multiplicity — it renders via Vendure's Elasticsearch-backed `search` query, which doesn't
  expose arbitrary `customFields`; wiring it in would need a search-index mapping change, out
  of scope for this round.

`ReservationService` was split into six focused services during this round
(`ReservationService`, `ReservationPaymentService`, `ReservationTermService` (#357),
`ReservationErpSyncService`, `ReservationExpiryService`, `ReservationAvailabilityService`) to
stay under AGENTS.md's ~300-line guideline.

Stage 7 (trusted-customer auto-confirm, partial reservation) stays explicitly deferred per the
doc — no work started, none planned until real usage data exists.

## Current state (as implemented)

- Vendure's order state machine is unmodified — no custom `OrderProcess`, no state named
  "awaiting confirmation." Orders use Vendure's standard states.
- **"Confirm" is a manual staff action** that files the typed term for approval (#357, `docs/reservation-policy.md`);
  once approved, `ReservationService.reserveOrder` creates one `Reservation` row
  per order line (a hold with a TTL, see `docs/reservation-policy.md`). It does **not** transition
  `Order.state`, and it does **not** touch Vendure's own `stockAllocated` — the two
  mechanisms currently have no defined relationship, which is a real gap (see "Two-stage
  reservation model" below).
- **Can staff confirm?** The Admin query `orderConfirmability(orderId)` (permission and scope of reading the order)
  returns `allowed` and reason codes for the caller. It runs the same gates as `confirmOrder`/`reserveOrder`
  (`reservation-gates.ts`), plus the filing refusals (open term request, caller without an ERP user) and
  `ERP_REGISTERED` (an order managed in the ERP is not offered a confirmation; the mutation itself has no such gate).
  It writes nothing: the checks verdict is `OrderChecksService.previewHold`, the same holding rule evaluated on the
  current facts and policies without the order lock, stored results or failure records. The portal keeps no rules of
  its own; a reserved or cancelled order shows no confirm button, any other refusal shows it disabled with the reason.
- Stock allocation is otherwise untouched — no `StockAllocationStrategy` customization ties
  reservation to payment state yet.
- The storefront shows only fuzzy stock tiers (low/medium/high/none) to customers — never
  exact free-stock numbers.
- Pack-size/multiplicity (MOQ) is **not enforced anywhere** — confirmed gap.
- Price/discount/credit-term deviations are already gated by the external approvals service
  — a separate concern from stock reservation, out of scope here.

## Researched patterns (industry practice)

**ATP (Available-to-Promise)**: mature systems track on-hand, allocated/reserved, and free
(ATP) stock as distinct numbers. Customer-facing fuzzy tiers should be computed from ATP, not
raw on-hand.
[ShipBob](https://www.shipbob.com/blog/available-to-promise/)

**Three reservation-trigger patterns**: reserve-on-payment (Vendure's own default,
`DefaultStockAllocationStrategy` on `PaymentAuthorized`/`PaymentSettled`), reserve-on-
placement (short TTL, higher hoarding risk), reserve-after-manual-confirm (recognized B2B
wholesale pattern — matches this project's non-prepaid path).
[Vendure stock-control](https://docs.vendure.io/guides/core-concepts/stock-control/)

**Oversell mitigation under fuzzy visibility**: atomic compare-and-set against free stock at
the reservation-write step (not real-time exact-number display to the customer), short hold

- release-on-timeout.
  [Redis inventory reservation](https://redis.io/tutorials/inventory-reservation-in-real-time-with-redis/)

**Pack-size/MOQ enforcement**: standard practice enforces at product-page stepper, cart, and
server-side checkout — server-side is non-optional. Ask the customer to correct; don't
silently round on B2B orders.

**Vendure-native building blocks** (don't reinvent): `stockOnHand`/`stockAllocated` per
`StockLocation`, `DefaultStockAllocationStrategy`, `StockLocationStrategy`. Vendure has no
built-in TTL/expiring-reservation or ERP "pending reconciliation" concept — that part is
genuinely custom to this project (`plugin-reservation`).

## Business constraints (from the client)

- Prepaid orders should auto-reserve stock immediately.
- Non-prepaid orders require manual staff confirmation before reservation — this _is_ "order
  confirmation" in this business.
- ERP-side (the ERP): reservation transitions the order to "на согласование" (pending
  reconciliation) in the ERP; reservation TTL is set at that same transition.
- After reservation, credit-limit/price/discount checks apply via the existing
  external approvals service — out of scope here.
- Completed/cancelled orders never re-enter "awaiting confirmation."

## Target architecture (agreed direction)

### One source of truth for free stock — two-stage reservation model

Do not let the same unit of stock be counted as reserved by both `Reservation` and Vendure's
own `stockAllocated` without an explicit conversion rule between them.

- **`Reservation`** — temporary business hold. Created before actual fulfillment; has a TTL;
  can expire or be released; drives the confirmation queue. Records: who confirmed, created
  at, expires at, creation method (auto/manual), stock location, quantity, ERP-sync state.
- **`stockAllocated`** — Vendure's own final commitment, created when the order is finally
  accepted into fulfillment. Must not double-decrement ATP alongside an active `Reservation`
  for the same units — the conversion from `Reservation` → `stockAllocated` must be atomic
  (single transaction).

**ATP formula (decided)**: `ATP = stockOnHand - stockAllocated - activeReservations`. No
`safetyStock` term — confirmed not needed for this business.

**Customer-facing stock tiers (decided)**: `SearchResult.stockLevel` is a tier computed from the
ATP of the viewer's branch warehouses only (`includedInBranchAtp` warehouses of the counterparty's
branch, else `GlobalSettings.defaultBranchId`; the API resolves guests against the default branch)
— never a total across branches. The storefront shows it to logged-in customers only (see
`docs/pricing.md`, "Guest display"). Tiers: none = ATP ≤ 0, low = 1–4, medium = 5–19, high = 20+. Thresholds are
computed on mivend's side (not in search-service) and stored in the database, not in code.

**Packs (#300):** an order line's `quantity` and Vendure's `quantityAvailable` are in base units (the variant stays in
base units, see "Branch-conditional packaging"). For a variant with `unitRatioToBase` > 1 on a branch that sells by
packages only (`BranchSettings.packagesOnly`), the tier counts whole packs: `floor(ATP / ratio)`, so fewer than one pack
is `OUT_OF_STOCK` and the thresholds above apply to packs. Every `stockLevel` goes through `StockLevelService`, which
reads the ratios of a batch in one extra query (branch settings only when some variant has a ratio). The storefront
refusal message converts `quantityAvailable` to whole packs and names the pack unit for such lines.
A ratio with no whole multiple within 1000 packs (or at most 1) stays in base units; a ratio such as 1.5 counts
sellable packs in whole steps of 3 base units. Query cost: one extra `product_variant` SELECT per `getTiers` batch (the
ratio cannot ride on the ATP query, which reads `stock_level` and `reservation` only), plus one or two branch-settings
reads when the batch has a pack variant; never per variant. The `inStock` filter deliberately counts base units: items with less than one pack stay listed (and visible to customers), so stock-accounting gaps surface and get fixed at the source (#301, not planned).

**Inbound stock for deleted warehouses:** a `stock` event whose warehouse is unknown is retried (the warehouse event may not be
consumed yet), unless the latest inbox event for that warehouse is a processed deletion tombstone — then the fact is ignored,
because the warehouse never existed here (`warehouse-tombstone.query.ts`, #167).

**Known limits of the tiers:** the external `inStock` filter uses search-service's `onHandAndErp` availability (on hand and ERP
available, for the viewer's branch warehouses) while `stockLevel` uses mivend's ATP; the only remaining
divergence is allocations and active reservations, which search cannot know, so right after a
reservation an item can pass the filter and show "out". Admin-API
contexts (manager portal) have no Customer, so they see default-branch tiers and filter, not their
own branch scope (see #123 for manager-portal branch scope).

**UI status of the tiers (as of 2026-10-04, differs from the decision above):** the backend emits four
tiers (`OUT_OF_STOCK`/`LOW_STOCK`/`MEDIUM_STOCK`/`HIGH_STOCK`), but `MvStockBadge` and the storefront
mappers only know three states (out / low / ok), so medium and high both render as "In stock".
Showing four distinct states is pending (needs labels/colors).

### Single reservation service, two triggers

One transactional method, e.g. `ReservationService.reserveOrder()`, handles the actual
stock-check + reservation-write for **both** paths:

- **Prepaid** — an `EventBus` listener (or custom `StockAllocationStrategy`) on
  `PaymentAuthorized`/`PaymentSettled` calls `reserveOrder()` automatically. Must be
  idempotent: a repeat event, or the `PaymentAuthorized` → `PaymentSettled` transition, must
  never create a second reservation for the same order.
- **Non-prepaid** — `confirmOrder()` (existing, staff-facing) becomes a thin wrapper:
  permission check, record who confirmed, then call the same `reserveOrder()`.

This guarantees identical stock-safety behavior regardless of which path triggered the
reservation — no divergent logic between "automatic" and "manual."

**Payment classification (superseded by #222 stage 2a)**: the reserve trigger is no longer a per-method
classification. The placement policy stores `Payment.metadata.placement.route` (`erp-now`,
`after-payment`, `manager-confirmation`) at checkout and `ReservationPaymentService` reads it:
`erp-now` reserves at placement (TTL = `placement.reserveDays` for prepayment, else the default (3 days)),
`after-payment` (card, also when over the limit: the payment covers the excess and cures the order) reserves once the payment is Settled (30 days), `manager-confirmation` (cash/bank transfer over the limit) and
payments without a route (admin-created orders) wait in the confirmation queue (the global
`autoReserveOnPlacement` switch now only affects orders without a route). See `docs/payments.md`.
An unpaid prepayment order may leave for the ERP before payment once a `credit.limit-exceeded` request with the
`prepayment` reason, sent by a staff action on the order card, is approved (`docs/external-approvals.md`, Prepayment).

### Concurrency safety

Stock check + reservation write must be atomic — never read-then-check-then-write as
separate steps (two concurrent orders can both read the same free-stock number). Use a DB
transaction with row locking (`SELECT ... FOR UPDATE`) or an atomic conditional `UPDATE`,
with retry on conflict. Postgres-level transactional correctness is sufficient for this
project's scale — do not introduce Redis solely for this; there is no Redis in this project at
all since issue #128 moved the job queue off BullMQ to Postgres, and it is not a requirement
for atomic stock reservation here.

### Reservation state (separate from `Order.state`)

Track reservation state as its own field, not folded into Vendure's order state machine —
order lifecycle, reservation, commercial approval, and ERP sync are four separate concerns;
merging them into one state machine multiplies combinations fast. States needed for the
synchronous model described above:

`NOT_REQUIRED | AWAITING_CONFIRMATION | RESERVED | EXPIRED | RELEASED | FAILED`

(Deliberately excludes `RESERVING`/`PARTIALLY_RESERVED`: the write is synchronous/atomic, and a short
order is simply `RESERVED` with less than ordered; the shortfall is read from the rows, see "Reserve what is free".)

The manager-portal UI can compute and show a combined business status from `Order.state` +
payment state + reservation state + approval state + ERP-sync state, without needing a
single unified state machine underneath.

### "Awaiting confirmation" queue definition

Query directly on `reservationState = AWAITING_CONFIRMATION` (a stored/computed field) rather
than reconstructing the condition from several indirect signals (no active `Reservation` AND
not `Cancelled`/`Delivered` AND non-prepaid AND not already being processed, etc.) every time
the queue is rendered — more reliable and matches this project's existing "push filtering
into a real, queryable field" convention (see the `backend-plugin-rules` skill's Pagination section's
`DiscountRegistryEntry` precedent for the same reasoning).

### Reserve what is free (#437)


The ERP never rejects an order for short stock: it reserves what is free, splits the line and carries on.
`reserveOrder` does the same. Per line it takes the location with the most free stock (the one existing
`freeQuantity`, under the stock-level lock) and reserves `min(ordered, max(free, 0))`; a line with nothing
free gets no row. A short order is `RESERVED` (one `ReservationConfirmedEvent` per saved row), the
shortfall is a warning, and the order goes on to the ERP. An order that got no stock at all is also
`RESERVED`, with no rows, and is not reserved again later (`RESERVED` without rows is a finished attempt).
Two concurrent reserves of one stock never over-reserve: the second gets only what is left.

- **Warning:** the check `order.warehouse-stock` (default `warn`; stages checkout, pre-reserve, pre-send-to-erp,
  on-edit) flags a line whose own reserve (active or taken over by the ERP) plus the best free branch location is
  below the ordered quantity. No branch or branch warehouse gives no finding. Stored results are recomputed at
  those stages, not on every stock change; the order card follows the live condition
  (`orderLineAvailability.warehouseShort`) and takes the tone from the check's policy.
- **Manager portal:** the order card shows `Reserve x / y` per line and the "Reserved x of y" warning from
  the rows and the order state (an unreserved line shows 0). This is not the `OrderLineShortfall` feature
  (staff trimmed demand).
- **ERP payload:** it always carries the full ordered quantity of every line. The order-level `warehouseId`
  is the warehouse holding the most reserved quantity (ties by id); an order with no row uses the ERP id of
  the first stock location of its branch; with none the send is skipped (`order has no warehouse for the ERP`).
  `reserveUntil` is the earliest row deadline, or now plus `defaultReservationDays` when there is no row.
- **Known gaps:** the ERP's own reserve is visible only through `erpAvailableQuantity`; the reserve-deadline
  sweeps work on rows, so an order with no row is not cancelled at its deadline by mivend. Line edits
  happen before the send and do not depend on the reserved quantity. `INSUFFICIENT_STOCK` stays in the
  failure-reason enum for old orders only; no code produces it any more.

- Known: the customer-facing status text of `RESERVED` still reads as stock reserved, though an order that got no stock is also `RESERVED`; the manager card flags such lines, the storefront does not.
- After a staff line edit the reservation rows are informational: the edit changes Vendure stock allocations, not rows, so a row quantity need not equal the line quantity.

### Soft reservation while an order waits for approval (#437)

An order whose `approvalState` is `AWAITING_APPROVAL` or `NEEDS_MANAGER_DECISION` holds its free stock internally
for `softReservationMinutes` (plugin option, default 4 days), so another customer cannot buy the same stock
meanwhile.

- **What is held:** the same per-line `min(ordered, free)` as the real reserve, written as `Reservation` rows with
  `status = 'soft'` (`creationMethod = 'soft-hold'`) right after the approval request is created. The order's
  `reservationState` does not change and no reservation event is published.
- **Internal only:** every reader of `status = 'active'` (ERP payload, write-off sync, reconciliation, expiry, staff
  confirm, extension) never sees a soft row; the manager reserved quantity per line counts active rows only.
- **Visible as a hold:** availability (ATP, the in-stock filter, the reserve check) and the holders list subtract soft rows.
  The order's own soft rows are added back where its own free stock is shown (shippable amount).
- **Ends by:** approval (the real reserve releases the soft rows in its transaction, then allocates), rejection or return,
  cancel, a line or delivery edit (see below), or expiry (the sweep flips due rows to
  `expired`, no side effects; the order stays waiting for the approval without stock). A failed soft hold is logged and never fails the approval request.
- **Edits:** an edit of a waiting order retakes the hold for the edited lines with the same end, so it never extends
  the 4 days; an ended hold is not revived. A changed approval request (a new version) starts a fresh hold; when the
  edit leaves nothing to wait for, the hold is released.
- The same hold is taken while a manual confirmation term waits for its decision (`docs/reservation-policy.md`).

### Durations and the ceiling

Kinds, durations, the automatic 14/180 day ceiling by prepaid state, manual terms, and what is checked where: `docs/reservation-policy.md`. The
non-prepaid default is the `ReservationPlugin.init({ defaultReservationDays })` option (3 days, read through
`ReservationSettings.defaultReservationDays()`, never the constant). The ERP-rejection release timeout is a separate option,
`rejectedOrderReleaseDays` (default 3). Per-channel/per-customer-segment overrides are not needed for stage 1.

**On expiry**:

- Non-prepaid: reservation → `EXPIRED`, stock returns to ATP, order returns to the
  `AWAITING_CONFIRMATION` queue — requires a fresh confirmation (re-check stock and, if
  needed, commercial conditions). **Since #194** a pending or unregistered order is cancelled at the
  deadline instead (`OrderCancellationService`, see `docs/order-contracts.md`, "Reserve and order
  cancellation"); a registered, in-progress or shipped order is left to the ERP, and an order that
  cannot be cancelled automatically (settled payment, an ERP-rejected registration) keeps this
  behaviour.
- A courier order waiting for its customer-added delivery point to be confirmed has no reserve to expire; it gets the
  same validity period from placement and is then cancelled (`point-confirmation-expired`) or, if it cannot be,
  flagged to staff once (`docs/order-contracts.md`, "Delivery point of an order").
- An order in the confirmation queue (`AWAITING_CONFIRMATION`, `FAILED` or `RELEASED`, no active reserve) has no
  reserve to expire either; it gets its wait term from placement (`docs/reservation-policy.md`) and is then cancelled
  (`held-order-expired`, `docs/order-contracts.md`, "Reserve and order cancellation"). Not touched: an order with an active
  reservation (a soft hold is not one), a settled payment, an ERP id, an ERP-owned order, or `approvalState` `AWAITING_APPROVAL` (the external
  approval request is open).
  An order in `NEEDS_MANAGER_DECISION` is cancelled at the deadline too, but not while its soft hold is alive (another
  request may still be open); `AWAITING_APPROVAL` with an open request stays protected after the hold as well.
- Prepaid: do **not** silently release a paid customer's stock. Use a longer TTL for this
  path, and on expiry move to a distinct "needs intervention" state with a task/notification
  for staff, rather than auto-releasing. Long after the end only the reserve is released (`docs/reservation-policy.md`,
  "Safety valve and reminders").

### Idempotency

`reserveOrder()` must be safe to call more than once for the same intent. Suggested
uniqueness key: `orderId + orderLineId + stockLocationId + reservationGeneration`, with at
most one active reservation per order line + stock location at a time.

### ERP integration — outbox, not a shared transaction

Reservation-write (local DB) and the ERP status transition cannot be one transaction across
two systems. This project already has a hard rule for this exact situation (the outbox-pattern
messaging invariant, see the `internal-sync-rules`/`external-integration-rules` skills): write to `sync_outbox` in the same local transaction as the reservation, and let
a separate worker deliver the ERP command, retrying with backoff, never silently dropping a
failure. Each command needs a stable `reservationOperationId` so ERP can safely receive the
same command twice without creating a duplicate document/reservation.

**On ERP unavailability**: keep the local reservation active (don't cancel it just because the
ERP is briefly unreachable), queue the outbound command for retry, surface an "ERP sync
error" status to staff, and only escalate to a task/notification after a configured retry
limit — releasing stock on a transient sync failure risks reselling something already
promised to a customer.

### Commercial approval stays a separate step, after reservation

Reserve first (so the item can't be sold to someone else while under review), then run
credit-limit/price/discount checks via the external approvals service. If rejected,
release the reservation. Tradeoff: a rejected order holds stock for its review window — keep
that TTL tight and monitor slow-to-approve orders separately, rather than reordering the
steps.

### Ordering above stock

A customer may order more than the warehouses hold, zero stock included, and is ready to wait (#463). The server keeps
core's `outOfStockThreshold` at a back-order value on every start, which lifts the cart and checkout caps of core; the
control is the `order.warehouse-stock` check: its `cart` policy refuses the quantity only when set to `block`
(default `warn`). The shop API flags such a line with `OrderLine.shortOfStock` (a cart is judged live, a placed order
by its stored finding) and the storefront marks it with a warning icon and a tooltip without stock figures. The
reserve takes what is free. Core allocates at placement only the quantity that exists
(`BranchStockLocationStrategy`), so a remainder hides nothing from other orders, and free stock computed for an
order adds its own allocation back (`own-allocations.ts`).

### Courier (freight) delivery

Courier delivery is its own plugin, `plugin-freight-shipping` (ShippingMethod code
`freight-delivery`, created idempotently at boot like `pickup`). It is offered to every counterparty buyer
(`freightEligibilityChecker`). A courier order without a usable point is accepted: the check
`delivery.freight-trading-point` holds it and the ERP send waits for a point (#463); `freightPointGuard`
refuses only a point of another counterparty. A held courier order is not reserved, paid or not, and an
unpaid one falls under the held-order expiry; a point the buyer adds after placement does not reach the placed order, staff
set it (a buyer-added point also needs its ERP id). The preferred point is assigned automatically
(see `docs/access-control.md`, "The preferred trading point is self-healing"). The storefront
renders the delivery options from `eligibleShippingMethods` and applies the method the customer
selected; the shipping price is currently zero (price rules are not defined yet). A manager creating
an order for a client picks the method and one of the client's own points the same way, self-pickup by
default (`docs/order-contracts.md`, "Delivery point of an order").

### Pack-size / MOQ

Independent of the reservation work above. `multiplicity` (already a visible field in the
manager Catalog table) is the single source of truth — the current dev/seed data is a
placeholder only; real ERP-sourced `multiplicity` values are confirmed correct once ERP
integration is live, so no separate data-audit step is needed before enforcing validation.
Normalize: null/0/negative = data error, `1` = no constraint, `>1` = required step. Enforce
server-side at every mutation point that can change order quantity (add line, update
quantity, checkout, order-confirm, API-driven changes) — this is the one point that's
non-optional; product-page/cart-level checks are UX sugar on top, not a substitute. Don't
auto-round silently.

**Opt-in per branch (#219, #241).** Multiplicity is enforced and shown only when the check
`order.multiplicity` is enabled and blocks at stage `cart` for the order's branch (a branch policy row
overrides the global one; default off, edited in "Controls and policies"). The old
`BranchSettings.enforceMultiplicity` flag is gone: migration `1791519000000` moved it into policy rows.
When off, the interceptor and reservation skip it and the storefront hides the Multiplicity cell/block.
The pack rule below is unaffected. A ERP multiplicity > 1 therefore applies only where the policy is on.
ERP import keeps writing the field. Both enforcement points call
`PackagingPolicyService.requiredMultiple`, so they always agree. The same rule is checked again when the order moves to payment (`multiplicityOrderProcess`, shop api only, from `AddingItems` to `ArrangingPayment` and from there to `PaymentAuthorized` or `PaymentSettled`): a pack that changed after the line was added is refused in the cart with the step named, never discovered after payment at the reserve step (#525). The same rule is reported as a
finding (`order.multiplicity`, stages `cart`, `pre-reserve`, `on-edit`; default consequence `hold` at
`pre-reserve`, `warn` at `on-edit`), whatever the cart policy is.

**Only some SKUs are constrained — this is intentional, not a partial implementation.** In ERP,
a package multiplicity only applies to items whose default sales unit of measure
("Ед. изм. для продажи по умолчанию") is itself a package (a screenshot from the client showed
this: a boxed item has a "упак" unit with a quantity coefficient, e.g. 20 pcs/pack; most items
have no such package unit and sell by piece with no constraint). `multiplicity` is nullable for
exactly this reason: **ERP should only send it for items that actually have this default
package sales unit set**, as the single resolved coefficient (e.g. `20`), not as the two raw
ERP fields (default sales UoM + package coefficient) separately — omit the field entirely for
everything else. The contract given to the ERP's integrators is the Integration Service's event schema; keep it
in sync with this paragraph if either changes.

### Fractional quantities: sell in a small base unit

Vendure stores `OrderLine.quantity` as an integer and the core cannot be changed, so mivend never stores a
fractional quantity. Goods sold by measure (draught liquids in millilitres, weight, length) are modelled with a
base unit small enough that every sellable amount is whole: millilitres, grams, millimetres. Price is per base
unit; the variant, stock, reservations and the order line are all in that unit.

- The ERP's own unit (litre, kilogram) is shown through its ratio to the base (`ratioToBase`); a quantity arriving
  in the ERP unit is converted to base units and rounded only if the result is not whole.
- Choose the base unit in the ERP when the product is created: a base unit too coarse for the smallest sellable
  amount cannot be fixed by mivend.

### Order weight/volume and branch-conditional packaging (mivend#103)

Decided architecture, not yet implemented. Two ERP-sourced facts drive this, both confirmed live
against ERP (a test database) by upstream, not theoretical:

- `ProductChanged.defaultSalesUnitId` (upstream#143, contract `@nlightn22/event-contracts`
  0.43.0+) — resolved server-side by ERP, always present, never a raw "unset" marker. Equal to the
  product's base unit → no constraint. Different from the base unit → **ERP's own semantics for
  this field is "sellable only in this packaging, not by piece"** — confirmed with the ERP
  developer directly (upstream#144, closed as resolved-by-#143: there is no separate
  "mandatory packaging" flag, it's the same field).
- `UnitChanged` (still not consumed by mivend as of this writing) carries, per unit
  (`owner_id=null` = shared classifier, `owner_id=<productId>` = product-owned packaging unit):
  `ratio_to_base` (units-per-package, consistent across products), `weight_kg`/`volume_l` (for
  the packaging unit as a whole, not per piece inside it).
  `volume_l` is the package volume in litres (the source carried cubic metres before the 2026-12 fix); mivend
  stores and shows it as m³ (`UnitRecord.volumeM3`, `unitVolumeM3`), dividing by 1000 on receipt.

**Data model — single variant stays in base units, ERP data is informational, enforcement is
branch-conditional:**

1. `ProductVariant` stays exactly as today — one variant per product, priced and quantified in
   base units (pieces). Do **not** switch the variant's SKU/price/quantity-unit to the packaging
   unit, and do **not** introduce a second per-unit variant — the catalog is shared across
   branches (not duplicated per branch, see `docs/sync.md`), so a global "this variant IS a box"
   resolution can't represent "piece-sale allowed in branch A, packaging-only in branch B"
   simultaneously.
2. Add `unitRatioToBase`/`unitWeightKg`/`unitVolumeM3` to `ProductVariant.customFields`, resolved
   from `UnitChanged` via `defaultSalesUnitId` at import time (same handler pattern as
   `product.handler.ts`). Purely informational — used only to compute order weight/volume:
   `weightPerPiece = weightKg / ratioToBase`, summed across order lines (`Σ weightPerPiece ×
quantity`), displayed on storefront checkout/order confirmation and the manager portal's order
   detail. Never gates whether an order can be placed.
3. Whether the packaging constraint is actually **enforced** is a per-branch business decision,
   not an ERP fact applied uniformly — confirmed with the developer: the same SKU may be
   piece-sellable in one branch (e.g. retail) and packaging-only in another (e.g. wholesale),
   depending on the counterparty's branch. Model this as a new field on
   `access-control`'s existing `BranchSettings` (`packages/plugins/access-control/src/entities/
branch-settings.entity.ts`, issue #66's per-branch business-config pattern — same table
   already holding `defaultPriceTypeId`/`defaultWarehouseId`), e.g. `packagesOnly: boolean`
   (default `false`; #214 replaced `allowPiecewiseSale`, inverted). Resolved the same way as the rest of `BranchSettings` — via
   `BranchSettingsService.resolveEffective(ctx, branchId)`, with its existing global-default-branch
   fallback.
4. Enforcement itself extends the existing `MultiplicityOrderInterceptor`
   (`packages/plugins/moq/src/multiplicity-order.interceptor.ts`) rather than adding a parallel
   mechanism: when `defaultSalesUnitId` differs from the base unit AND the resolved
   `BranchSettings.packagesOnly` is `true` for the order's branch (any ratio, below or above 1, #214), treat
   the smallest whole-package base quantity as the effective required multiple (same "quantity % N === 0" check the
   interceptor already does for `multiplicity`) — reuse, don't duplicate, the check/error shape
   (`InvalidMultiplicityError`). When `packagesOnly` is `false` (or unset with no branch
   settings configured), no packaging constraint applies regardless of what `defaultSalesUnitId`
   says — piece-level sale is allowed.
   When the pack rule applies it REPLACES the variant's `multiplicity` as the effective multiple (it is not an
   LCM): a variant with `multiplicity` 10 and a pack of 6 is sold by 6, at the order interceptor and at reservation alike (`PackagingPolicyService.requiredMultiple`). A ratio with no whole multiple within
   1000 packs is not enforced and the line is sent by base unit. The same decision (`PackagingPolicyService`,
   preferred TradingPoint's branch, then `order.customFields.branchId`) drives the interceptor, the
   `order.submitted` `unitId` and the manager view; a line whose quantity is not whole packs goes by base unit.

Not needed for this: per-branch catalog duplication, Vendure `ProductOption`/multi-variant unit
selection, a shared-stock-across-variants strategy — all avoided by keeping a single variant in
base units and treating packaging as an order-time constraint, not a catalog-time one.

### Seller organization on the order (mivend#201, #202)

- Entering `ArrangingPayment` stamps `OrderLine.customFields.organizationId` from the variant
  (single statement inside the transition transaction, repeated on every re-entry). A variant without
  an organization blocks that transition for everyone, and the stamp itself re-checks it: it writes
  only organizations read in that statement and fails the transition if a variant lost its
  organization after the first check.
- ProformaInvoice split (one `ProformaInvoice` per organization, created under a per-order advisory lock so a double
  submit yields one set), the `reserveOrder()` gate and the `order.confirmed` builder read the line,
  never the variant. `order.confirmed` is a different thing (see "Order contract" below).
- Not modeled: a per-warehouse organization check. Reservation picks the warehouse by branch stock,
  the organization comes from the product's storage location; they are not cross-checked.

### Which stock number is which (read before comparing with the ERP)

| Field | Meaning | Source |
| ----- | ------- | ------ |
| `StockLevel.stockOnHand` | physical stock on the warehouse | ERP stock stream `quantity` (register of stock on warehouses) |
| `StockLevel.stockAllocated` | mivend's OWN allocation counter (Vendure); not the ERP's reserve | mivend reservations |
| `StockLevel.erpAvailableQuantity` (custom field) | the ERP's free quantity: on hand minus the TOTAL ERP reserve of every type | ERP stock stream `availableQuantity` |
| active reservations | reservation rows of mivend orders | mivend |

The ERP's reserve is never in `stockAllocated`: compare it with `erpAvailableQuantity` (reserve = `stockOnHand - erpAvailableQuantity`). Comparing the ERP reserve with `stockAllocated` once produced a false "the stream loses reserves" alarm. Organization stock (`stock_organization`) is a separate register and is unreliable for blocking while the ERP writes some shipments off twice; it only warns.

### One availability formula (#72, #66)

- Per location: `freeQuantity` (`packages/plugins/reservation/src/free-stock.ts`) = `stockOnHand - stockAllocated -
  active reservations`, capped by `erpAvailableQuantity` when known, floored at 0. Scope of a branch =
  warehouses with `includedInBranchAtp` (`ReservationAvailabilityService.findBranchStockLocationIds`), never `isActive`.
- Consumers: ATP sum (storefront tiers, `getAvailableToPromiseBatch`), the raw-SQL `IN_STOCK_SQL` twin (pinned by
  `in-stock-filter.int.test.ts`), the reserve check and its failure detail, the manager order-line column
  (`availableStock(productVariantId, orderId)`, the best single location of the order's branch), and the native
  stock checks/allocation (`BranchStockLocationStrategy`: same scope and cap, local reservations not visible there).
- Tiers show the sum over the branch; a line reserves from one location, so the reservable number is the max.
- The reserve takes that max per line, floored at 0, and the shortfall is a warning, not a refusal (see "Reserve what is free").

### Failed automatic reserve and the ERP's reserved quantity (#199)

- **A failed automatic reserve is visible to staff.** Both auto paths (non-prepaid at placement,
  prepaid at payment) store `Order.customFields.reservationFailureReason`
  (`INSUFFICIENT_STOCK`, `ERP_EXPORT_DATA_MISSING`, `NOT_ELIGIBLE`, `UNEXPECTED`; a technical enum
  like `reservationState`), `reservationFailureDetail` (SKUs with need/available, or the missing ERP
  data such as "no active contract") and `reservationFailedAt`. A partial `customFields` update, never
  `save()` of an unhydrated Order. Any successful reserve clears all three. The order itself stays
  `AWAITING_CONFIRMATION`. Missing ERP-export data and pack-size violations are treated as expected failures
  (recorded, not thrown out of the placement handler); anything else is recorded as
  `UNEXPECTED` and still rethrown.
- **Manager portal:** a "Reservation failed" panel on the order page (reason and one line per SKU /
  missing item), a "Reserve failed" badge and a "Reservation failed" chip/filter in the order list
  (reason set; a successful reserve clears it). The manual confirm answers with the same reason and
  lines. The customer sees nothing new.
- **The placement handler decides on the stored state**, not on the event's Order copy: a repeated or
  racing placement event cannot roll a `RESERVED` order back to `AWAITING_CONFIRMATION`.
- **The local reserve is handed over only for what the ERP holds (#236).** Per variant, the ERP's
  reported quantity is compared with local active + already handed-over quantity: covered or more
  releases the local reserve; `0 < erp < local` releases only the covered part (the row is split, the
  remainder stays active); zero keeps it active and reports a discrepancy, except when a warehouse
  order exists (`warehouseStarted`, the ERP closed the reserve by the order scheme). A variant the ERP
  does not mention keeps its reservation (also one that vanishes from a later answer after a partial
  hand-over: it stays active until its own expiry); a rejected result changes nothing (see #204).
  Handed-over quantity is marked by `Reservation.erpHandedOverAt`, never by plain `released`.
  `order-changed` and the registration result both run under `reserve-order:<id>`. The local
  reserve keeps its own expiry, so `reservationState` is `RELEASED` only when nothing remains active.
- **Expiry and cancel** (#194, `docs/order-contracts.md`): cancelling the reserve (A) and cancelling the
  order (B, which includes A) are different operations; at the shared deadline ERP does A and mivend does
  A and, for pending/unregistered orders, B. One `OrderCancellationService.cancel` serves every cancel
  path under the `reserve-order:<id>` lock; the registration result is applied under the same lock.

### Who holds a reserve: what customers and staff see (#112)

- **The ERP's reserve is stored, not subtracted.** `order-changed` (per-line `reservedQuantity`, order-level
  `reserve_until`) and `order-registration-result` (`reservedLines`) upsert `erp_order_reserve`
  (order, variant, quantity, until). One atomic upsert per variant, so replays and concurrent events leave one
  row; a missing `reserve_until` never clears a known date. It is a display and audit fact: the availability
  formula (`freeQuantity`) does not read it.
- **Customer:** `OrderLine.reserved` / `reservedUntil` on the Shop API (own orders, through the order the
  customer can already read). Reserved means an active local reservation or an ERP quantity above zero, on a
  not-cancelled order; until is the earlier of the two dates. No source, no quantities.
- **Staff:** Admin `orderReservationDetails(orderId)` (our reservation rows of every status plus the ERP's
  quantity, shown on the first order line of that variant) and `variantReservationHolders(productVariantId)`
  (orders holding that variant, earliest expiry first, limited to orders the staff member can see). The
  order page lists them under the reservation panel; the manager product page lists the holders.
- Not covered: reserves the ERP holds for orders mivend does not know, which only show as the ERP's
  `availableQuantity` cap.

### Order contract (mivend#205)

All contract and organization decisions are collected in `docs/order-contracts.md`.

- The ERP registers an order under one contract of the customer; the contract's organization is the
  document header organization and the ERP distributes line organizations itself (this later splits
  the order into separate sales documents and settlements). So `order.confirmed` carries
  `organizationId` = the contract's organization and `contractId` = `Contract.erpId`, with no line
  organizations, one event per order with one warehouse. Our own split (proforma invoices, payment split,
  reservations) stays on the line organization.
- `Order.customFields.selectedContractId` is set when the order enters `ArrangingPayment`
  (`contractOrderGuard`, plugin-acquiring). Selection order: (1) the stored selection if still valid
  (active, same counterparty, with an organization); (2) the counterparty's main contract if active;
  (3) any other active contract of the counterparty: same price type as the customer's price type
  first, then the most recently created, then the lowest `erpId` (deterministic); (4) none: the
  order still enters checkout and the finding `order.contract-unresolved` is reported (#241). `isActive` mirrors the ERP deletion mark and only a
  minority of counterparties have an active main contract, hence (3). `reserveOrder()` and the
  builder re-check with the same rule. Out of scope for now: contracts with dedicated limits and
  per-brand/per-position contracts.
- Staff change it with `setOrderContract` (permission `UpdateOrder`, order scope as for the order
  list, history note). Allowed only while the order has no active reservation and the ERP does not
  have it yet; it takes the same advisory lock as `reserveOrder()`, so a change cannot interleave
  with a reservation (and with it the `order.confirmed` publish).

### Permissions

A `ConfirmOrder` permission (covers confirm + release — one staff action from the operator's
perspective), grantable to Manager/Operator/Administrator, checked in the UI, the resolver,
and the service layer (never rely on hiding a button). A separate, more restricted
permission (e.g. `ForceReserveOrder`) for overriding a stock shortfall — don't grant this to
regular Manager/Operator by default. Start with these two; only split further
(view-only/extend-TTL/resend-to-ERP as distinct rights) if a real need for that separation
shows up — this project's existing permission model grants by meaningful capability, not by
maximal upfront granularity.

### Audit (decided)

Reuse Vendure's own `HistoryEntry` mechanism (surfaced via `ReadEntityHistory`) instead of
building a bespoke audit table — write a `HistoryEntry` on the `Order` for each reservation
lifecycle event (created, confirmed, released, expired, force-overridden, ERP-sync result),
carrying line/SKU/location/quantity/ATP-at-the-time/acting-user/reason in its `data` payload.
Visible directly in the native Vendure Admin UI's order history timeline (port 3000) — no
new manager-portal UI needed for this to be inspectable.

### EventBus usage

Fine for triggering `reserveOrder()` after a payment event, for outbox event creation, for
audit/notifications/analytics. Do **not** rely on `EventBus` alone as the stock-safety
guarantee — the actual reservation check-and-write must be a synchronous transactional
service call, not something inferred purely from an event having fired.

### Error handling

Return structured errors, not a generic "confirmation failed" message: error code (e.g.
`RESERVATION_ALREADY_EXISTS`, `ORDER_NOT_ELIGIBLE`,
`INVALID_MULTIPLICITY`, `PAYMENT_NOT_CONFIRMED`, `ORDER_ALREADY_COMPLETED`,
`ERP_SYNC_FAILED`, `CONCURRENT_RESERVATION_CONFLICT`) plus line/SKU/required-qty/available-
qty/location context, so the manager-portal UI can show exactly what's wrong per line.

## ERP cancel trace (#526, design, not built)

Prod case 2026-12-22: the order showed Cancelled, then Shipping, with no reason. The root cause was on the Integration
Service side (an unposted draft read as cancelled); this section is only the trace the portal should keep.

What the streams carry today: `OrderRegistrationResult` and `OrderCancelResult` carry a refusal code and text (stored
as `erpRejectionReasonCode/Text` and shown on the order card); `OrderState` carries only facts (`statusCode`,
`isPosted`, `isDeleted`, per-line `cancelledQuantity`), never a reason. So a cancel that arrives as a state is a fact,
not a stated reason, and the portal must not invent a reason text.

Design:
1. When a state derives `cancelled`, store the facts that produced it on the order (`erpCancelFacts`: posted, deleted,
   cancelled lines, the ERP time) and write one history entry "Cancelled by the ERP" with them; no free text.
2. When a later state derives an active status for an order that the ERP had cancelled, write one history entry
   "Restored by the ERP" and set a note flag on the order card until a person dismisses it; the state follows the
   ERP status again (today a cancelled order ignores later statuses, check `OrderErpStatusService.apply`).
   Cancelled is terminal today, so this is a state-machine change: decide what the local cancel already released
   (reservations, stock, discount grants and limits, the ERP cancel event already published) before building it.
   Dismissing the note needs a named right and an audit entry; without the right the control is disabled with a note.
3. The order card shows both entries and the facts in ru and en (i18n keys on both portals); the refusal reason from a result event stays as it is.
4. Tests on real Postgres: cancel by state stores the facts and one entry; the same state twice stays one entry;
   restore writes one entry; a cancel result with a reason keeps its reason; concurrent state and cancel request.

Open before building: whether the Integration Service will add a reason to `OrderState` (then item 1 stores it as a
code); the contract owner decides, mivend adapts in the same window.

## Deferred (not stage 1)

- Trusted-customer auto-confirm (skip manual confirmation for established, low-risk
  non-prepaid customers) — a real, likely-valuable idea, but deliberately deferred until the
  core manual/auto path is stable and there's usage data to define real criteria (no overdue
  debt, sufficient credit limit, account age, no cancellation history, order value under a
  threshold, no scarce SKUs, no price/discount deviations). Design `reserveOrder()`'s trigger
  parameter now to accept a `manual | auto-prepaid | auto-trust-rule` reason, even though only
  the first two callers exist yet — keeps this extension point open without building the
  unused rule engine today.
- Partial reservation, automatic order-splitting, multi-warehouse reservation.

## Decisions (resolved 2026-07-15)

- Payment classification and the per-method TTL override were replaced by the placement route
  (#222 stage 2a, see above); the per-method custom fields no longer exist.
- TTL: see `docs/reservation-policy.md` (kinds, durations, ceiling by prepaid state).
- `safetyStock`: not needed — dropped from the ATP formula.
- Audit: reuse Vendure's `HistoryEntry`/`ReadEntityHistory` — no new audit table.
- `multiplicity` data: will arrive correctly once the ERP integration is live; current seed data
  is a placeholder only — no separate data-cleanup step needed before enforcing validation.

## Placing an order on behalf of a counterparty (manager portal, #312)

Decision: the new-order customer picker lists any active counterparty found by a server-side search
(name, legal name, INN; 20 results per query). An order can be placed only for a counterparty that has a
linked, activated portal customer; one without it is shown with the reason "Portal access not
activated" and cannot be selected. Activation stays in the portal-access flow, not in order entry.

## Implementation order

Follow the staged rollout from "Recommended sequence" implicit above: (1) data model —
`Reservation`/`stockAllocated` relationship, ATP formula, reservation-state field; (2) single
`ReservationService.reserveOrder()` with concurrency-safe write + idempotency; (3) manual
confirmation path (`ConfirmOrder` permission, `AWAITING_CONFIRMATION` queue, manager-portal
UI); (4) automatic prepaid path (`PaymentMethod` customFields, `EventBus` listener); (5) ERP
outbox integration for the reservation → "на согласование" transition; (6) pack-size/MOQ
server-side validation; (7) deferred items (trusted-customer auto-confirm etc.) only after
the above is stable.

### Cancel entry points (#194)

- Shop API `cancelOrder(code)` (owner only: another customer's order or an active cart is "not found") and admin API
  `cancelOrderAsStaff(orderId)` (permission `CancelOrder`, order scope as for the order list) both call
  `OrderCancellationService.cancel` with reason `customer-request` / `staff-request`.
- The result is a union: `OrderCancelSuccess { outcome }` or `OrderCancelRefused { reason, message }`
  with reason SHIPPED | IN_PROGRESS | PAID | REGISTRATION_REJECTED (outcomes: CANCELLED | CANCEL_REQUESTED | ALREADY_CANCELLED; `LEFT_TO_ERP` stays internal to the deadline path). A refusal is
  a result, not an exception. Rules: `docs/order-contracts.md`, "Cancellability" and "Who may cancel".

## Available-to-promise formula

ATP = `stockOnHand` - `stockAllocated` - active local reservations, capped per StockLocation at the
ERP's own `availableQuantity` where known (issue #72). The ERP is the only source that sees holds from
other channels, so its number is the defense against those.

- A local reservation is subtracted for its whole `active` lifetime, regardless of `erpConfirmedAt`. Stopping
  at ERP confirmation (an earlier revision) left a window where neither number reflected the hold if the ERP's
  confirming stock event was delayed or dropped, an oversell risk (audit 72). The `min()` cap never
  double-subtracts, so there was nothing to protect against.
- A reservation is released locally only on a real `CANCELLED`; `RESERVED`/`CONFIRMED`/`SHIPPED`/`DELIVERED`
  statuses deliberately do not release it (an unverified status is not trusted).
- The cap is per StockLocation because the ERP's `availableQuantity` is per warehouse; capping after summing
  would mix scopes. A location the ERP never reported a stock change for has no cap (local number only).
- Without a branch, or when no Warehouse resolves for it, the default StockLocation is used.

## Event subscribers and the stale order save

The reservation plugin's event subscribers use `subscribeAndLog` (a bare fire-and-forget `.subscribe()` hid
failures) and a fresh `RequestContext`, never `event.ctx`. `event.ctx` is the still-open transaction of the
`OrderService.transitionToState()` call that published the event, and that call saves its own stale in-memory
order after publishing. A subscriber write on that shared connection can land before the trailing save and be
silently reverted (`reservationState` kept going back to `NOT_REQUIRED`). A fresh context runs on its own
connection, and `writeOrderReservationState` re-verifies the write and retries a bounded number of times.
It writes with `repo.update()` of the changed keys only, because `.save(order)` recomputes calculated fields
(`taxSummary`) that need relations a narrow load does not have.

`hasCheckFindings` is covered by an `OrderProcess` (`orderCheckFlagProcess`): on every transition out of the cart
it stamps the stored finding count onto the in-memory order, so core's trailing save writes the current value
instead of reverting it (#243).

## External approval state

`Order.customFields.approvalState` (`NOT_REQUIRED` | `AWAITING_APPROVAL` | `NEEDS_MANAGER_DECISION` | `APPROVED`,
default `NOT_REQUIRED`) and `approvalReason` (a stable code) with `approvalDetail` (data) track an order's approval by the external approvals service
(`plugin-external-approvals`, request types `credit.limit-exceeded`, `price.below-floor` and `discount.above-limit` (a manual line discount, judged by the limit table of the approvals service and held like the floor kind): a customer order with a line below its floor price, or without any floor, goes to manager confirmation at placement and is requested (both kinds of line in one request; a product without an ERP id holds it); see `docs/external-approvals.md`). It does not replace `Order.state` or
`reservationState`; a rejected, returned or cancelled result moves the order to `NEEDS_MANAGER_DECISION` and never
cancels it. `AWAITING_APPROVAL` and `NEEDS_MANAGER_DECISION` block export (`blocksExport`). Transitions are pure
and live in `approval-state.ts`; an illegal one throws.

Order mechanics around the state (all central, each step reads the stored state, never the event that triggered it):

- An over-limit order, or one of a customer with overdue debt (term control, #449), is held at placement (`manager-confirmation`, `AWAITING_CONFIRMATION`, not reserved), so no
  `order.confirmed` exists yet. While `approvalState = AWAITING_APPROVAL`, `reserveOrder` refuses every trigger with
  `ApprovalPendingError` (a not-eligible error, no failed reservation state). In `NEEDS_MANAGER_DECISION` it refuses
  too (code `APPROVAL_NOT_PASSED`): there is no manager override of the floor price or the credit limit (#436); the
  manager changes the order (re-evaluated through the edit path) or cancels it. An over-limit order always takes the
  `manager-confirmation` route, even when the customer acknowledged the excess.
- Approved: `OrderApprovalResolvedEvent` reserves the held order with the `external-approval` trigger (skips the
  automatic hold like a staff confirmation, same lock and expiry). A stock failure is recorded on the order
  (`reservationFailureReason`, state `FAILED`) and logged; the approval stays `APPROVED`, staff confirm again.
  A sweep (5 min) releases `APPROVED` orders still `AWAITING_CONFIRMATION` without an active reservation, so a lost
  event is harmless.
- A request that ended `failed` is resent as a new version on the next evaluation of the order or by a 5-minute sweep
  (30 min apart, at most 5 failed versions); an order held for a missing manager or ERP id is re-evaluated by a sweep
  too, so assigning the manager moves it to `AWAITING_APPROVAL` without an edit (docs/external-approvals.md).
- Cancelling the order (any path into Vendure `Cancelled`) moves `AWAITING_APPROVAL` or `NEEDS_MANAGER_DECISION` to
  `NOT_REQUIRED` (`order-cancelled`); `APPROVED` is left.
- Edits (`OrderLinesEditedEvent`, `OrderDeliveryEditedEvent`) of an order placed over the limit or overdue recompute the
  assessment with the placement's own service: still over the limit gives a new request version when the body changed
  (the older approval stays open, its result is refused as stale); no longer over the limit returns the state to
  `NOT_REQUIRED` and the order stays held for a manager.
- Export belt: `order.confirmed` is skipped with a distinct approval reason while the state blocks export; the redrive
  rebuilds it only when the stored state stopped blocking (the manual-send-hold release never releases it).
- The credit limit is judged on the potential shipment amount (free warehouse stock caps each line), not the ordered
  total; rule, formula and limits: `docs/payments.md`, "Potential shipment amount".
- The customer always completes the order: no credit limit, floor price or missing assigned manager refuses it at
  checkout. The hard bans apply to the manager's approval. A no-manager order is placed on the manager route and held
  (`CREDIT_NO_MANAGER` / `FLOOR_NO_MANAGER` / `DISCOUNT_NO_MANAGER`) until a manager is assigned or the order is changed or cancelled.
