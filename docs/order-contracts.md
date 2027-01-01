# Order contracts and organizations

Decisions for how an order is tied to a customer contract and to the selling organizations.
Issues: #201, #202, #203, #205, #237 (ERP rejection handling is #204, tracked separately).

## Two different organization concepts

| Concept                   | Where it lives                                  | Used for                                               |
| ------------------------- | ----------------------------------------------- | ------------------------------------------------------ |
| Line organization         | `OrderLine.customFields.organizationId`         | Proforma invoices, payment split, reservations (our own split)  |
| Order (header) contract   | `Order.customFields.selectedContractId`         | `order.confirmed` header: contract + contract's organization |

- The line organization comes from the product: one storage location = one product = one
  organization (`ProductVariant.customFields.organizationId`, winner election in
  `StorageLocationStreamHandler`, per-location rows in `storage_location_assignment`).
- The ERP registers an order under one contract of the customer. The order document has a header
  organization bound to that contract, and each line carries its own organization that the ERP
  distributes itself from the storage location. That distribution later splits the order into
  separate sales documents and settlements inside the ERP. We do not send or imitate it.
- We split on our side too: one proforma invoice per distinct line organization in the cart (one cart with
  three organizations gives three proforma invoices), created at cart confirmation, independent of the
  payment method.

## A product without an organization is not sellable (#201)

- Hidden in the customer catalog and search (both backends; the external search service also gets
  `requireOrganization`, the local post-filter stays as a safety net). Staff see it with a marker.
- Hard gate at cart confirmation (transition to `ArrangingPayment`), re-checked when the stamp is
  written and in `reserveOrder()` and the `order.confirmed` listener. Nobody, including a manager,
  can override it. A skipped `order.confirmed` is never silent (`skipped` outbox row, shown on the
  Integration health page).
- Missing organizations are an expected data condition (some storage locations legitimately carry
  none), so the Integration health page shows a "variants without organization" counter.

## Which contract an order gets (#205)

Evaluated when the order enters `ArrangingPayment` and re-checked by the reservation and the
event builder with the same rule:

1. The stored selection (`selectedContractId`), if still valid: active, same counterparty, has an
   organization.
2. The counterparty's main contract, if active.
3. Any other active contract of the counterparty, chosen deterministically: the later end date
   (no end date counts as the latest), then the lowest `erpId`.
4. Nothing suitable: confirmation is blocked with a clear reason ("no active contract") shown to
   the manager and to the customer.

Why a fallback: `Contract.isActive` mirrors the ERP deletion mark, and in the current data only
about one in six counterparties has an active main contract while about two in five have at least
one active contract. Requiring the main contract would block most customers. The ERP itself picks
the main contract, otherwise the first suitable one, so any active contract is acceptable to it
as long as the pair is consistent.

Staff can change the contract before confirmation (`setOrderContract`, permission `UpdateOrder`,
order visibility scope as for the order, history entry). Allowed only while there is no active
reservation and the ERP has not received the order, and only to an active contract of the same
counterparty. It takes the same lock as `reserveOrder()`. The customer has no choice for now.

## ERP-mandated order controls (#237)

The ERP refuses to post an approved order unless two controls pass (its check
`ПроверитьВозможностьОтгрузкиОтваровПоОрганизациям`). They are **ERP requirements, not mivend business
rules**: mivend computes the same rules early so staff see the reason before the ERP rejects the order. Both
are providers of the checks framework (`docs/checks-and-policies.md`) on the subject type `order`.

| Code                                      | Reason in `facts.reason`                |
| ----------------------------------------- | --------------------------------------- |
| `erp.contract-with-storage-organization`  | `no-contract-with-line-organization`    |
| `erp.organization-stock`                  | `line-organization-stock-short`         |

**One organization per line (owner decision, deliberately narrower than #237's "intersection / sum over
organizations").** A line is sold by exactly one organization: its stamped organization
(`OrderLine.customFields.organizationId`, resolved to the organization's ERP id), the election winner of the
storage-location rows. Both checks judge only that organization O and the finding is shown on that line. Other
organizations' contracts or stock never rescue the line. The ERP's own distribution of a line over organizations
may differ, but a line with no contract with its organization cannot be distributed to any contract, so check 1 holds the manager stages by default (owner decision, #437); check 2 stays a warning.

**Inputs, per order line** (product P by its ERP id, order warehouse W, buyer counterparty C, line organization O):

- **W** is the ERP warehouse of the order: of its active reservations when there are any, otherwise of the
  stock location with most free stock per line; the warehouse holding most quantity wins, ties by id (the same
  rule as the `order.confirmed` warehouse). Unknown W means no finding.
- **O** is the line's stamped organization. Absent or unresolvable O means no finding (unknown, not flagged).
- **Storage organizations** = organizations of the `storage_location_assignment` rows of P with
  `warehouseId = W`. Rows without a warehouse or organization are not counted. O must be among them (it holds the
  storage place at W); if it is not, that is a data inconsistency and the line is not flagged. They feed only the
  per-organization breakdown in the facts.
- **Contract organizations** = `organizationId` of C's contracts with `isActive` and `isCustomerContract = true`,
  matched on the buyer's own counterparty id (the flag alone also covers employees' contracts).
- **Stock** = `stock_organization` rows (`isActive`), summed per organization, negative balances included, in the
  product storage unit.

**Check 1 `erp.contract-with-storage-organization`:** the line fails when C has no such contract with O.

**Check 4 `contract.signed-copy-required` (#548 B), the order-blocking switch:** the order's contract (the one resolved by
the rule above) must have a staff-confirmed scan (`ContractFileConfirmService.hasVerifiedSignedCopy`, origin and QR never
count). A finding exists only when a contract is resolved and has no confirmed scan; no contract is the job of check 1.
The provider is registered off (`defaultEnabled: false`): nothing changes until the owner turns a policy row on on the
policies page, which is the switch. When on, the defaults are `hold` at `pre-reserve` and `pre-send-to-erp`, `warn` at
`checkout` and `on-edit` (the customer is never stopped at checkout); the consequence of each stage is the owner's to set.

**Check 3 `erp.order-date-in-contract-term` (#469):** a separate control, not an ERP requirement. For a line with an
organization O, the contracts of C with O (the same active customer contracts as check 1) are read at the order's
business day (`orderPlacedAt` in the process zone via `localIsoDay`, today while the order is not placed; term ends
inclusive, status from `contractStatus`). The order's contract is the one resolved by the rule above (`chooseOrderContract`:
selection, else main, else the fallback). When it is one of those contracts, only it is judged: flagged when `upcoming` or
`expired`, passed when covering or without a term, whatever the counterparty's other contracts say. Otherwise the line is
flagged when every such contract is `upcoming` or `expired`; a covering contract, or one with no term (`unknown-term`,
ERP-imported),
passes the line. The facts list the contracts that were judged. A missing or inactive contract is
check 1's finding, never this one's. Facts: `reason` `order-date-outside-contract-term`, `orderDay`, `organization`,
`contracts[{erpId, validFrom, validTo, status}]`. Default `warn` at every stage (policy rows, editable); the term of a
contract changes through the contract stream or the portal, which already marks stored results stale. Commitments are not
evaluated against orders (no clean seam: the consumption read is an external call that must not run inside the order
check lock, and a line-to-brand/category mapping and the order's own share are not modelled).

**Check 2 `erp.organization-stock`:** `needed = line quantity / storage-unit ratio to base`; `available` = stock of
O for P. The line fails when `needed > available`. A product without a stock row of O has `available = 0`.
The check is skipped for the line when O has `controlsStock = false` (null or true keeps it controlled) and for the
whole order while the ERP setting `ignoreOrganizationStockCheckForAll` is true. The ratio is `UnitRecord.ratioToBase`
of the product's `storageUnitId`; a missing unit, or a zero or negative ratio, reads as 1.

**Facts** (structured, no prose): `reason`, `productErpId`, `sku`, `warehouseErpId`, `organization` `{id, name}`
(O), and `storageOrganizations[{id, name, stock, hasContract}]` (every storage organization at W, for the
tooltip, O highlighted). Check 2 adds `needed` and `available` (O only).

**Consequences are policy rows**, not code: default `warn` at every stage, except check 1 (`erp.contract-with-storage-organization`): `hold` at `pre-reserve` and `pre-send-to-erp`, `warn` at `checkout` and `on-edit` (a row that already exists keeps its value; change it on the policies page); `hold` is allowed at `pre-reserve` and
`pre-send-to-erp`; `block` and `require-approval` are not allowed for orders (the customer's order is always
accepted). Under `hold` an automatic trigger leaves the order in the manual confirmation queue
(`AWAITING_CONFIRMATION`, nothing reserved or sent); a manual staff confirmation is the release. A failing
provider is logged, counted in the order-check health data and the flow continues (owner decision), never read as
"no findings" in stored results. A hold at `pre-send-to-erp` is released by staff confirming the order or by a policy
change away from `hold`; both re-drive the held send.

**Stages wired:** `checkout` (after the transition to `ArrangingPayment`, after commit, never on the customer's
path), `pre-reserve` (inside `reserveOrder()`, under its lock), `pre-send-to-erp` (the `order.confirmed` builder),
`on-edit` (staff recompute `recomputeOrderChecks`). One result set per order: the newest run replaces the rows of
older stages. `Order.customFields.hasCheckFindings` is the list filter flag.

**Freshness.** A change of a contract, `stock_organization` row, storage location assignment or the order's lines
marks the stored results of affected non-cancelled orders stale (`needs recompute`); the panel recomputes on read.
An order with no stored findings has nothing to flag, so a *new* failure of a clean order appears at its next
recompute point (reserve, send, edit or panel read).

**Message keys.** Findings store facts and a key, never prose; every rendering must say these are ERP
requirements: `erp.contract-with-storage-organization.missing` ("No contract with <organization> for <product>;
create a contract with that organization (ERP requirement)") and `erp.organization-stock.short`
("<organization> holds M, needed N (ERP requirement)").
End customers see at most a soft generic note, never these.

**Known gaps (ERP side).** The ERP's own skip rules are mirrored from the published flags only: an organization the
ERP never flagged is treated as controlled, so mivend can still be stricter than the ERP, hence a warning and not a
block. The storage-unit conversion is one place, the order check data service (`storageUnitRatios`). Changing a flag,
the setting or a unit does not mark stored results stale; they refresh at the next recompute point. The manager's
line availability (`OrderLineAvailabilityService`) applies the same skip rules (`organizationStockControlled`), so a
manager is never refused a quantity the check no longer flags. Confirmed from the 1C posting code: the organization stock register is kept in the product's storage unit, the coefficient is base units per unit, so `needed = base-unit quantity / storage coefficient` (the balance may be fractional). Order accounting flags are stored as last non-empty
value: an event without them does not clear a stored one.

## Order data controls (#241)

Four controls that used to refuse checkout (or the reserve) are checks of the subject type `order`
(framework: `docs/checks-and-policies.md`). The customer is never stopped at checkout: the guards of
`ArrangingPayment` only stamp the organization and the contract; the findings are shown to managers
(header card "Order controls" and under the line on the order page) and the automatic reserve is held.

| Code                                | Fact (`facts`)                                              | Stages (default consequence)                                  |
| ----------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| `order.line-without-organization`   | `sku`: no stamped organization and the variant has none     | `checkout` warn, `pre-reserve` hold, `on-edit` warn           |
| `order.contract-unresolved`         | `reason: no-usable-order-contract` (buyer known, none picked) | `checkout` warn, `pre-reserve` hold, `pre-send-to-erp` hold (hard), `on-edit` warn |
| `delivery.freight-trading-point`    | `reason: no-active-trading-point` (freight, no usable point) | `checkout` warn, `pre-reserve` hold, `pre-send-to-erp` hold (hard), `on-edit` warn |
| `delivery.freight-point-unconfirmed` | `reason: trading-point-unconfirmed`, `tradingPointId`, `placedAt` (placed freight order, point added by the customer, no ERP id yet; message `delivery.freight-point-unconfirmed.waiting`) | `pre-reserve` hold (hard), `pre-send-to-erp` hold (hard), `on-edit` warn |
| `erp.buyer-counterparty-missing`    | `reason: buyer-without-counterparty` (message `erp.export-data-missing.customer`) | `pre-send-to-erp` hold (hard) only |
| `erp.export-data-missing`           | buyer without ERP counterparty, product without ERP id, no ERP warehouse | same                                             |
| `order.multiplicity`                | `sku`, `quantity`, `requiredMultiple`                       | `cart` block, `pre-reserve` hold, `on-edit` warn; all off by default |
| `credit.limit`                      | `availableCredit`, `orderAmount`, `excessKopecks`           | `checkout` hold, `on-edit` warn                               |

- A hold at `pre-reserve` keeps the automatic reserve in the confirmation queue (`AWAITING_CONFIRMATION`); the
  manual confirmation is the release of the hold only. `reserveOrder` consults the hold before its gates, so a
  data gap queues the order instead of failing it. The reserve then keeps its transactional gates: staff
  confirming an order without a contract, an organization, a buyer or a product ERP id gets
  `ErpExportDataMissingError` (reservation state `FAILED`, nothing reserved) until the data is fixed, so
  `OrderSubmittedBuilder` is never reached for such an order. If a reservation exists and the contract
  disappears later, the send is held by `order.contract-unresolved` at `pre-send-to-erp` (skip reason: the held reason
  of an order check policy), never a throw (`order-submitted.builder.test.ts`; hold and gate: `reservation.service.test.ts`,
  `order-data-checks.int.test.ts`).
- **A hold is not a bypass of a missing-data gate (owner decision).** Hold means "cannot proceed
  automatically"; the manual confirmation overrides only holds a manager can legitimately waive (the
  organization-stock policy; freight without a trading point is not one, see below). The data the ERP event needs (usable contract,
  selling organization, buyer's and products' ERP ids, warehouse) is never waived: the reserve refuses the
  manual confirmation with `ErpExportDataMissingError`, shown to the manager as "Missing data for the ERP: no
  active contract (use Change contract on the order page); SKU X: missing organizationId", and the order page
  lists the same findings and offers "Change contract". So `order.confirmed` can never be built for such an
  order. Freight is not an ERP-export gate (the builder skips the send until the point is usable), so its
  hold is the same kind of hold: per #437 no hold is waived by staff, the order leaves it only when the point
  is set (or the order switched to pickup) and the checks are re-run.
- `block` is allowed on the order subject at the stage `cart` only (a quantity that breaks the pack multiple is
  refused when it is added); never on `checkout` or later.
- `credit.limit` at `checkout` is read by the placement decision (`assess` -> `decidePlacement`), not by
  `isHeld`: `hold` = the over-limit order is placed and waits for manager confirmation (the former default of the
  branch flag; it is not a refusal and not the `pre-reserve` hold), `warn`/`info` = it may go to the ERP now after the customer's acknowledgement (the explicit
  acknowledgement step stays as it was), disabled = no limit control. The finding shows the manager why. Changing or resetting the policy applies to
  orders placed afterwards; placed orders are not recomputed.
- Branch scope: every policy can be overridden per branch (`docs/checks-and-policies.md`). The former branch
  toggles `enforceMultiplicity` and `allowExceedingCreditLimit` are the branch overrides of `order.multiplicity`
  (`cart`, `pre-reserve`, `on-edit`) and `credit.limit` (`checkout`).

## Editing an order's lines before confirmation (#233)

Staff (permission `UpdateOrder`, order visibility scope) can change a line quantity, remove a line, or cut the
order to what stock covers. The stage rule is `decideEdit`, built on the same facts as order cancellation
(`order-cancellation.decision.ts`): refused when the order is cancelled, shipped, started by the warehouse, or already
sent to the ERP (`erpOrderId` or the confirmed event already published); then only cancelling is possible. A paid
order stays editable, and so does one the ERP rejected. An ERP-owned order is never editable. The edit takes
`reserve-order:<id>`, so an edit and a reserve of the same order serialize. A quantity must respect the pack
multiple; the last line cannot be removed (cancel the order instead).

- **Reservation.** An active reservation does not block an edit. Under the same lock the edit skips the still unsent
  `order.confirmed` outbox row (refused if it was sent meanwhile) and releases the reservation through
  `ReservationService.releaseReservations`; the order goes back to the confirmation queue (`RELEASED`) and staff
  confirm again, which re-runs the `pre-reserve` checks and reserves the new quantities. **No automatic re-reserve
  (decided in #233 follow-up):** a reserve can fail on stock, contract or export data, so inside the edit it would
  either roll the edit back or leave it half done; after the commit it would publish `OrderReservedEvent` and send
  `order.confirmed` to the ERP with no staff decision about the edited order. Reconfirming stays a staff step.
- **Lock order.** The edit takes `proformaInvoices-for-order:<id>` first and `reserve-order:<id>` second
  (alphabetical, `docs/concurrency.md`); the proforma reissue re-enters the first. No path takes them in the other
  order (withdraw takes only the proforma lock; the reserve paths never touch proformas). A race test runs edits,
  a concurrent proforma lock holder and a reserve together.
- **Vendure allocation.** The project does use Vendure's own allocation (`stock_movement` ALLOCATION/RELEASE,
  `StockLevel.stockAllocated`, part of `freeQuantity`). The edit writes lines directly (Vendure refuses placed
  orders), so `OrderLineStockSyncService` keeps it consistent: more quantity allocates the difference, less releases
  it, a removed line is released and its (net-zero) ALLOCATION/RELEASE `stock_movement` rows are deleted with it, because the
  movement rows hold a foreign key to the line. Whether a line is allocated is read from its own ALLOCATION/RELEASE rows
  (never guessed from the order state), so a placed order that was never allocated is left alone and a release can
  never exceed what is allocated. Verified against `@vendure/core` 3.7.3 `StockMovementService`: ALLOCATION and RELEASE
  rows store a positive quantity (`stockAllocated` +q / -q), SALE stores -q and lowers both `stockAllocated` and
  `stockOnHand`, CANCELLATION restocks `stockOnHand` only; the net allocated of a line is ALLOCATION - RELEASE + SALE.
  **Race with the placement transition:** Vendure writes the state change and the allocation in one transaction without
  any advisory lock. The edit refuses an order that is still `active` (a cart) or a draft, and takes a row lock on the
  order before reading it: an in-flight transition either already updated the row (the edit waits, then sees state and
  allocation together) or has not (the edit sees an active order and refuses). A concurrent test covers both orders of
  the transition's statements. The real service cannot be bootstrapped in the integration harness (no Vendure test
  setup in the repo), so the test uses a stand-in with the same semantics. `OrderLineEvent`/`OrderModifiedEvent` are deliberately not published. Reservation rows keep the
  removed line's id as plain history (`orderLineId` is a varchar with no foreign key).
- **Rejected orders.** An ERP-rejected order may be edited and is re-sent after staff reconfirm: the builder's
  duplicate guard already lets an `order.confirmed` through when the previous submission was rejected (owner decision 5,
  `order-submitted.builder.test.ts`), with a new event id for the same order uuid.
- **Releasing for an edit** publishes only `ReservationReleasedEvent`; its one listener is plugin-sync's internal outbox
  (`reservation.released`, paired with the `reservation.created` written when the reserve was made, same as the manual
  release button). erp-integration has no listener of it (guarded by a test) and no Kafka cancel/release command is produced. An unsent
  `order.confirmed` is skipped first.
- **Proforma invoices.** After the lines change, `OrderLinesEditPortRegistry` calls the erp-integration adapter,
  which reissues the order's proforma invoices (new version per organization, an organization left without lines
  is cancelled) when the order already has any, in the same transaction, and publishes `ProformaInvoiceIssuedEvent`
  for each new version. A paid snapshot is never rewritten (existing contract): a quantity increase leaves the paid
  version and `differenceAfterPayment` reports the positive difference; a decrease reports a negative one (an
  advance in the ERP).
- **Limits.** A quantity is 1..1,000,000 and must respect the pack multiple; `splitOrderLinesByStock` on an order
  already within stock is a no-op returning no lines.
- **Overpayment.** If the edited total falls below what was paid, nothing is credited by mivend: payments are money
  on the counterparty balance held in the ERP, and an overpayment is an advance the ERP offsets against the next sales
  invoice (`docs/payments.md`); the order page shows "overpaid by Z" from `erpPaidAmount` and, through the check `order.overpaid` (`on-edit`, default `warn`, re-run when the ERP reports a changed paid amount; a policy turns it off), a notice under the totals, toned by the policy consequence, saying
  the amount is not refunded by mivend and stays as an ERP advance for the next sales invoice. mivend has no
  refund-to-balance mechanism and none was invented.
- No customer notification and no credit-limit re-evaluation on an edit (owner decision).
- **One availability function.** `OrderLineAvailabilityService` (erp-integration, registered into plugin-reservation's
  `OrderLineAvailabilityPortRegistry`) gives per line: free quantity per branch warehouse (the reserve's
  `freeQuantity` rule, best location per warehouse) and the stock of the line's OWN organization (the check-2 rule,
  other organizations never rescue it). `available = min(best warehouse, own organization stock)`,
  `fitting = min(needed, available)`, `limitedBy` = the smaller source. The Admin query `orderLineAvailability`
  feeds the order page (per-warehouse and per-organization needed vs available per line). Sibling lines of the
  same product are judged independently, as the reserve does.
- **Automatic split** (`splitOrderLinesByStock`): every short line is cut to whole packs of `fitting`; a line where
  nothing fits is removed; the cut part is stored as one `order_line_shortfall` row per line (requested, kept,
  shortfall, `limitedBy`, administrator) for demand statistics. Manual edit (quantity/remove) records no shortfall.
  The Admin query `orderLineShortfalls(orderId)` (ReadOrder, order visibility scope) feeds the manager order page
  panel "Cut for lack of stock": per cut line the sku, requested/kept/cut and the limiting source.
- **After an edit** prices are re-resolved for all lines (`OrderService.applyPriceAdjustments`; Vendure's own
  `adjustOrderLine` refuses placed orders), an order history note records who changed what, the checks are
  recomputed through `OrderChecksService.run(..., 'on-edit')` in the same transaction and
  `OrderLinesEditedEvent` is published.

## `order.confirmed` contents

- One event per order (one warehouse, see "Order events topic" below); never per organization.
- Header `organizationId` = the selected contract's organization (`Organization.entityId` of the
  `organization-changed` stream, a GUID, never our numeric id) and `contractId` = `Contract.erpId`.
  The ERP validates that the contract belongs to the customer and that its organization equals
  `organizationId`, and rejects the order otherwise.
- Lines carry `productId`, `quantity`, `priceTypeId` and no organization.
- The schema is owned by mivend and lives in the shared `@nlightn22/event-contracts` package
  (subject `mivend.order.commands.v1-value`, compatibility `FORWARD`, Confluent wire format). Procedure:
  change the schema in the package repository on a branch, review by the ERP side, publish by
  pushing to its `master`, bump the dependency here. See `docs/integration-health.md` for the
  contract drift indicator on the Outbound tab.

## Payment allocation (#206)

An ERP payment fact is applied to the named document, or to the current head of its version chain when that is
superseded, then FIFO over the counterparty's open documents in the same organization; a remainder becomes an advance.
The paid snapshot is never rewritten. Rules: `docs/payments.md`, "Payment allocation".

## Proforma invoices

Terminology (owner decision, #223): our payment request is a **proforma invoice** (the entity was named `ProformaInvoice` before
#223); "sales invoice" is reserved for the ERP's fact of sale (ERP realization), which mivend never issues. It will be mirrored as a read-only, ERP-owned `SalesInvoice` (fact of
shipment) in a later task; #223 only frees the name.

- Proforma invoices (`ProformaInvoice`, one per distinct line organization) are created for the payment methods that
  need them: pay-by-proforma-invoice and online payment. Orders on deferred terms get no automatic proforma invoices:
  the ERP holds the accounting documents (sales documents after its own distribution, settlements).
- **Versions and snapshots (#206, implemented).** A proforma invoice is an immutable snapshot: number, organization,
  lines (`ProformaInvoice.lines`, with variant, quantity, prices and discounts), amount and currency at issue time.
  Per (order, organization) the content hash decides: unchanged content returns the same snapshot; changed content
  creates a new version (the same document id `<order number>-<NN>` with `version` + 1 in the number, its own issue and due date, kind `order-changed`,
  `supersedesId`/`supersededById`) and marks the unpaid older one `superseded` (kept, never edited, still payable). A
  paid snapshot stays paid and no new version is created for it: the order shows "order changed after payment,
  difference X" (current organization content minus the paid amount); no new proforma invoice is issued for the difference, it is settled through the ERP and the paid snapshot is never rewritten. An
  organization that left the order has its unpaid snapshot cancelled. Not an accounting document and not synced to
  the ERP.
- **Request on demand.** Shop `requestProformaInvoices(orderCode)` (an order of the same counterparty, including a colleague's) and Admin
  `requestProformaInvoicesForOrder(orderId)` (permission `UpdateOrder`, order visibility scope). Allowed for a placed,
  non-cancelled order on any payment form and terms; refused for a cart and for a cancelled order. Idempotent and
  serialized per order (`proformaInvoices-for-order:<orderId>` advisory lock). Checkout creates version 1 through the
  same service, so a later request with unchanged content returns it.

## Reserve and order cancellation (decided and implemented in #194)

Implemented as `OrderCancellationService` (plugin-reservation), `order.cancel-requested` (outbound) and
the `order-cancel-result` stream (inbound); the decisions are recorded here and in #194. The ERP-side facts come from
upstream#178 (read from the ERP configuration and checked with live tests on a test order).

### Two operations

| | What it does | Who and when | In ERP |
| --- | --- | --- | --- |
| **A. Cancel the reserve** | Zeroes the reserves of an order; the order stays alive | ERP by its scheduled job at the order's "reserve until" date (`РезервДо`); mivend at its own expiry (releases its reservations) | Posting a "closing of customer orders" document |
| **B. Cancel the order** | Cancels the order and, with it, its reserves (B includes A) | The customer on request; mivend at the reserve deadline, for orders that can still be cancelled | "Mark for deletion" on the order |

Closing (A) is not a cancellation of the order. It is the routine write-off ERP runs for every order in the
end, cancelled or shipped; posting it never refuses and silently does nothing for an order with a sale.

### Cancellability (technical condition for B, from what ERP already checks)

- **Pending** (no warehouse order, no sale; `erpStatus` UNDER_APPROVAL/APPROVED or not registered yet):
  cancellable, automatically.
- **Order or sale exists** (`hasOrder`, i.e. PICKING, or any later status): refused at once with no request to a
  person. The ERP answers the same way (`ORDER_IN_PROGRESS`, `ORDER_SHIPPED`). Returns are a separate flow.
- A `REJECTED` order was never created by the ERP: an explicit cancel by the customer or staff cancels it locally
  without a cancel request (at the reserve deadline it keeps its own #204 rules).
- The server is the single source of "may be cancelled now": `Order.cancellable` (shop and admin API) is computed
  through the same decision function; both portals show the cancel button from it alone.
- No partial cancellation is modelled.

### Held order without a reserve (#428)

An order held at placement in the confirmation queue (`reservationState` `AWAITING_CONFIRMATION`, `FAILED` or `RELEASED`, no active reserve)
would wait for staff indefinitely. `HeldOrderExpiryService` (plugin-reservation, a step of the `reservation-expiry`
task, no new setting) gives it the wait term of `docs/reservation-policy.md` counted from placement (`orderPlacedAt` plus the term of `orderWaitTerms`) and cancels it through `OrderCancellationService` with the reason
`held-order-expired` and `requestRegistered: false`. The sweep skips orders with an active reservation (a soft hold is not one, a released or expired row is not), a settled payment, an
ERP id, an ERP-owned order, `approvalState` `AWAITING_APPROVAL`, and `NEEDS_MANAGER_DECISION` while a soft hold of
the order is alive. The due condition is re-checked under the cancel locks (`CancelOptions.stillDue`), so a staff confirmation that
wins the lock first is never overwritten and a repeat sweep is a no-op. A refusal of the cancel flow leaves the order alone
without a notification. `orderPlacedAt` is stored in UTC and compared against the database `now()`, so only the database session time zone must
be UTC; the server container time zone does not matter and must not be changed for this. The sweep pages by
(`orderPlacedAt`, id), so refused orders stay due but never block later ones; each refusal is logged once per run and the
count is reported as `heldRefused` in the task result. The first sweep cancels the whole existing backlog at once.

### Who may cancel (owner-decided)

| Actor | Rule |
| --- | --- |
| Customer | Cancels own order without a manager's approval, only while the order is pending |
| Manager | Same condition, through the new `CancelOrder` permission |
| System | Reserve deadline expiry, only for a pending or unregistered order |

- A paid (settled) order is not cancelled automatically: refused until a refund flow exists.
- The ERP may still cancel any order itself; its deletion mark arrives as `markedForDeletion` and is applied.

### The reserve deadline

- The deadline is one shared date. mivend sends it as `reserveUntil` in `order.confirmed` (mandatory: with an
  empty `РезервДо` the ERP job only picks an order after about four months) and the ERP writes it to `РезервДо`.
- At the deadline ERP does A and mivend does A and, for a pending or unregistered order, B. Both are idempotent
  and the order of execution does not matter. An order that is in progress or shipped is left alone: its
  reserve is already used up, and mivend follows what the ERP reports.
- Not confirmed/unregistered order: mivend cancels it locally and, if `order.confirmed` was already sent, tells
  the ERP. It no longer returns to the confirmation queue.
- Prepaid orders and the ERP-rejected reserves (#204) keep their own rules (manual intervention / their deadline: the `rejectedOrderReleaseDays` plugin option, default 3,
  independent of `defaultReservationDays`).

### Signals from the ERP

- Posting the closing document does not rewrite the order, so the exchange exports **no `order-changed`** after
  any closure (live test). mivend must not wait for `order-changed` to learn that the ERP released or closed an
  order. The ERP side provides an explicit signal: a stream with the live reserve per order key, and the three
  base facts per order (warehouse order exists, sale exists, marked for deletion).
- mivend asks for B with `cancel-requested` on the order commands topic (see below); the ERP answers
  explicitly with `order-cancel-result` (`cancelled`/`rejected` with a reason). The
  `order-change-requests` stream is not used.
- A late `order.confirmed` after a cancel: a still-pending outbox row is marked `skipped`, and the ERP keeps a
  cancelled-`orderId` tombstone and rejects a late submit.
- If the ERP reports less than our reserve, only the covered part is handed over and the remainder stays active; zero keeps it all (#236, `docs/order-flow.md`).

### Statuses

- `erpStatus` is mivend's own; `erpOrderStatus` is the ERP's raw status. They stay separate. The three base
  facts map onto ours later (warehouse order -> assembled, sale -> shipped, waybill for delivered orders ->
  delivered, marked for deletion -> cancelled); a non-priority task.
- The customer sees a simplified status, staff a detailed one; the ERP only supplies facts.

### Kafka topic names (upstream#201, mivend#234)

- Names are `<writer>.<entity>.<kind>.<version>`. The ERP writes `erp.<entity>.events.v1` (one per stream, e.g.
  `erp.product.events.v1`, `erp.order-status.events.v1`); mivend writes `mivend.order.commands.v1`.
- All ERP order facts share ONE topic, `erp.order.events.v1`, key = order `uuid` (the ERP entity id for orders created in
  the ERP). The message is the protobuf `OrderEvent` envelope with a oneof; the Kafka header `type` is
  `registration-result | change-result | cancel-result | changed`. The consumer (`order-events-message.ts`) routes
  `registration-result`, `cancel-result`, `changed` to the inbox streams `order-registration-result`, `order-cancel-result`,
  `order-changed`, so the handlers are unchanged; `change-result` (no consumer yet) and any unknown type are skipped with a
  warning; a header that disagrees with the oneof case is dead-lettered.
- Replay from earliest is safe: the inbox is unique on `(stream, sourceEventId)`.

### Order events topic and warehouse semantics (decided with the ERP side; supersedes the earlier `order.cancelled` idea)

- One topic `mivend.order.commands.v1`, message key = `orderUuid`, one subject
  `mivend.order.commands.v1-value` (JSON Schema `oneOf` discriminated by the const `type`, also sent as
  the Kafka header `type`, FORWARD, Confluent wire format). Types: `confirmed` (today's `order.submitted` plus
  `type` and a mandatory `reserveUntil`) and `cancel-requested` (`eventId`, `orderUuid`, `requestedAt`). Schema:
  `order-events.ts` in `@nlightn22/event-contracts` (0.59.0). The old `order.submitted` topic is no longer
  published (integration contour, no dual publish).
- One order = one `confirmed` event = one ERP order = one `warehouseId`; no per-warehouse split, no
  `registrationUuid`, no warehouse on lines. The answer to a cancel is `order-cancel-result` per `orderUuid`
  (`cancelled` | `rejected` with a reason); a `confirmed` after a cancel for the same `orderUuid` is not registered.
- Warehouse semantics in the ERP: the reserve is per line; the header warehouse reserves nothing, it is only the
  preferred warehouse and the source of the shipping scheme. The ERP distributes each line over warehouses by free
  stock (preferred first, then the user's warehouse group, splitting a line when one is short). We send any
  warehouse from the order's reservations. Until the ERP switches to this standard autoreserve (tracked in
  upstream#179) the whole order is reserved at the warehouse we send.
- Products without a stock-keeping unit in the ERP are skipped from the reserve (the order still registers):
  their `reservedQuantity` is 0 and indistinguishable from "no stock" (accepted contract gap).
- `reserveUntil` is our deadline and the source of truth (ISO-8601 UTC); the ERP stores it as the order's
  "reserve until" and closes the reserve only after it, so it never releases earlier than mivend. Times coming from
  the ERP are treated as UTC only after upstream#187 (local time labelled as UTC) is fixed.
- Which organization/storage place the ERP reserves a line at is its own distribution; mivend's per-line warehouse
  choice (most available stock) and per-product organization winner are not coordinated with it (known gap).

### How mivend cancels (implemented, #194)

- One entry point, `OrderCancellationService.cancel(orderId, reason)`, under `withAggregateLock('reserve-order:<id>')`,
  the lock `reserveOrder` and the registration-result handler take, so a cancel, a manual confirm and a late
  registration result serialize per order. `reserveOrder` refuses a cancelled order.
- Decision (pure function `decideCancellation`): already cancelled -> no-op; shipped (order/fulfillment state or
  `erpStatus` SHIPPED/DELIVERED), in progress (`erpStatus` PICKING), or a settled payment -> refused, nothing
  automatic. Otherwise: the `order.confirmed` outbox row still waiting (pending or failed) -> row marked `skipped`
  (a conditional update that loses to a publisher holding the row) and a local cancel; sent but no `erpOrderId`
  -> `cancel-requested` and a local cancel at once; registered (`erpOrderId` set, written under the lock by the
  registration result) -> `cancel-requested`, `cancelRequestedAt`/`cancelReason`/`cancelRequestStatus=REQUESTED`
  recorded, no local cancel until the ERP answers.
- `order-cancel-result` (applied under the same lock): `cancelled` -> local cancel, `CANCELLED`; `rejected` ->
  `cancelRequestStatus=REFUSED`, `cancelRefusalReason`, staff notification, the order stays (a refusal after a
  local cancel is an error notification). One `cancel-requested` per `orderUuid` while a request is open; after a
  refusal the customer or staff may cancel again and a new `cancel-requested` (new `eventId`) is sent, which the
  integration side treats as a fresh command.
  - A repeat is a new operation: fresh `eventId`, same `orderUuid`; the integration side resets its earlier command
    for that order. A redelivery of the same message keeps the same `eventId` and is deduplicated, not a repeat.
  - Retry policy: the contract carries no attempt counter; the integration side is the authority on retries.
  - Known gap: repeat cancels are not rate-limited yet, and each refusal notifies staff as an error.
- Local cancel: release reservations, void the authorized payment, Vendure `Cancelled` with the reason in the
  history, `ErpOrderStatusEvent` CANCELLED, staff notification (a settled payment adds a manual-refund warning).
- Reserve deadline (`ReservationExpiryService`): the same service with `requestRegistered=false`: pending or
  unregistered orders are cancelled; a registered, in-progress or shipped order gets no local action and staff
  are warned once, one day after the deadline; prepaid and `REJECTED` orders keep their own rules; an order that
  cannot be cancelled automatically returns to the confirmation queue.
- `OpenDeferredExposureService` excludes `Cancelled` orders.

### Order status dictionary (sp#200; event-contracts 0.70.0)

No code knows an order status by name. Statuses are rows of one table, `order_status_reference`; every
business decision reads a row's **attributes**, never its code. `Order.customFields.erpStatus` is a plain
string validated against the dictionary; `erpOrderStatus` stays the ERP's raw `status`.

- **ERP-owned rows** (`source = erp`) come from the `order-status` stream (`erp.order-status.events.v1`,
  compacted, key = code): `code`, `name`, `rank`, `terminal`, `customer_visible`, `description`, `warehouse_started`,
  `shipped`, `delivered`, `cancelled`, `customer_group`, optional `is_deleted`. The ERP side owns the list and the
  derivation: `order-changed.status_code` is the status it computed from its facts (the five facts stay on the
  contract but mivend no longer reads them). A code missing from the dictionary retries like a missing dependency.
- **mivend-owned rows** (`source = mivend`) are the stages of our own send/registration pipeline, which the ERP never
  observes. They are provisioned at boot (`OrderStatusProvisioningService`, an atomic upsert) and the stream never
  overwrites them. Their role is an attribute: `initial` (a new order starts here), `submitted` (the ERP got the order),
  `rejected` (registration refused, non-terminal), `reservationConfirmed` (reserve confirmed by the ERP),
  `externalDefault` (status of an external order whose status cannot be derived).
- **Attributes decisions read:** `rank` (forward-only progression), `terminal`, `customerVisible`, `customerGroup`
  (storefront filter bucket), `warehouseStarted` (cancel refused), `shipped` (cancel refused, debt is in the ERP
  balance, an external order becomes `Shipped`), `delivered`, `cancelled` (an ERP cancel stays cancelled for every later status except a posted sale, a `shipped` or `delivered`
  status, which reopens the order; unmarking the deletion alone does not), plus the pipeline roles above.
- **Forward-only:** `OrderStatusDictionary.canAdvance` moves an order only to a higher rank; a `cancelled` status never
  moves; an unknown current status never blocks, an unknown next one does. The guard is mandatory: unposting a sales
  document drops the ERP facts back.
- **Consumers of attributes:** cancellation decision (`shipped`, `warehouseStarted`, `rejected`), write-off sync
  (`warehouseStarted`), deferred exposure and credit flag (not `shipped`/`cancelled`/`rejected`), reservation expiry and
  the health page (`rejected`), contract change (`initial`), external order state (`vendureState` from the flags).
- **API:** Shop and Admin `orderStatuses` return the dictionary; storefront and manager build labels, badge variants
  and filter groups from it. Customer-facing labels are per `customerGroup` (i18n keys per group, none per status); the exact status name stays in the badge tooltip and the history, and an unknown group falls back to the status name.
- **No active reserve (#511):** an external order whose status cannot be derived, with no live `erp_order_reserve` row and
  no `erpReserveUntil`, gets the mivend-owned row `NO_ACTIVE_RESERVE` (role `externalNoReserve`, terminal, customer group
  `no_reserve`, no shipment or warehouse flags) instead of the `externalDefault` row, which keeps meaning "unknown, young".
  It is not an ERP cancel and releases nothing; its Vendure state stays `PaymentAuthorized` (no flag selects another),
  so state-based manager counters are unchanged and no reserve figure counts it. A later derived ERP status or live
  reserve moves it on by the forward-only rule. One migration reclassified the existing cohort, writing one status
  history row per order.
- **No backfill:** there is no compatibility layer; an order keeps whatever status string it has.

### Delivery point of an order (#245)

The delivery method is the order's shipping line (`freight-delivery` or `pickup`); the point is
`customFields.tradingPointId` with its address snapshot `customFields.deliveryAddress`, both written at placement
(`ErpOrderService.onOrderPlaced`). The submit event carries `pointOfSaleId`/`deliveryAddress` only for a freight line
with a point; otherwise it is a pickup and carries neither.

- Storefront checkout: the point is the customer's preferred trading point at placement.
- Staff-created order: "staff" means `ctx.activeUserId` resolves to an Administrator (the rule of
  `placedByAdministratorId`), so an administrator placing a storefront-style cart for themselves is a staff order too.
  The manager chooses the method and one of the order client's active, visible points with Admin API
  `setDraftOrderTradingPoint(orderId, tradingPointId)` (`CreateOrder`, order visibility scope, draft state only,
  order lock; a point of another counterparty is refused; `null` clears it). Placement snapshots that point.
  With no point chosen and a pickup shipping line the order is self-pickup: no `tradingPointId`, no
  `deliveryAddress`, never the customer's preferred point (the branch scope still comes from it).
- A courier order without a usable point is accepted and held (#463): `delivery.freight-trading-point` holds the reserve
  and the ERP send (hard, `pre-send-to-erp` hold). `freightPointGuard` refuses only a point of another counterparty. The courier
  method is offered to every counterparty buyer.
  The submit event never downgrades such an order to pickup: a courier order without a known point is skipped
  with the held reason of an order check policy (a `skipped` outbox row; rows skipped earlier were rewritten to it by a migration; counted in the integration
  health panel), and an error finding of `delivery.freight-trading-point` on the order page, which judges a placed order
  by its own stored point), until staff set a point or switch to pickup, which re-drives the row at once.
  A customer-added point has no ERP id until staff confirm it and the ERP echoes it back (that flow is not built yet);
  a point without an ERP id is never sent anywhere. A courier order to such a point is held the same way by its own
  hard check `delivery.freight-point-unconfirmed` (the held reason; `delivery.freight-trading-point` does not flag it
  any more; the builder's own skip for it is only a backstop). The periodic `HeldSendRedriveService` sweep rebuilds the row once the point has an ERP id. Pickup orders are unaffected.
  Such a waiting order has the same validity period as a reservation: `defaultReservationDays`, counted from placement (`orderPlacedAt`). Staff either get the point confirmed or
  switch the order to pickup with `setOrderDelivery` before it ends. Past the deadline `PointConfirmationExpiryService`
  (a step of the held-send re-drive task, only for orders with a stored `delivery.freight-point-unconfirmed` finding at
  `pre-send-to-erp` (a stale one is recomputed first, one that cannot be recomputed is not acted on), not other held
  sends, and not while an open approval or term wait has a live soft hold) cancels the order through `OrderCancellationService` with the reason `point-confirmation-expired`. When the
  cancel flow refuses (paid, in progress, shipped) it creates one staff notification (`sourceType`
  `point-confirmation-expired`, `sourceId` = order id, guarded by an advisory lock and an existence check) and leaves
  the order alone; the message names the reason in plain words. The deadline and the unconfirmed-point state are
  re-checked under the cancel locks (`CancelOptions.stillDue`), so an extended period or a point confirmed since the
  sweep read the finding skips the order. `orderPlacedAt` is a timestamp without time zone compared against the database
  `now()`, so the Node process and the database session time zone must both be UTC. The integration health panel does
  not count the skipped row of a cancelled order. One failing order does not stop the others. The sweep rebuilds every skipped courier row per tick,
  which is cheap while the backlog is small.
- Editing a placed order: Admin API `setOrderDelivery(orderId, method PICKUP|COURIER, tradingPointId)` (`UpdateOrder`,
  order visibility scope; only staff, a customer asks the manager). It is allowed while the order is editable by the
  line-edit rules (#233): not sent to the ERP, not shipped, not cancelled (`OrderLineEditGuard`; an active reservation
  is released and a pending submission skipped, so staff re-confirm). Under the order lock it points the order's
  shipping line at the `freight-delivery` or `pickup` method and updates `tradingPointId` + `deliveryAddress` per
  column (courier: one of the client's active points; pickup: both cleared), and adds an order note to the history.
  Every shipping line gets the same method (one predicate, `hasFreightShippingLine`, is used by the guard and the
  builder). The shipping price is not recomputed: both methods use a zero-rate calculator today, so a switch changes
  no amount; a priced freight method must recompute it here. `branchId` is deliberately not recomputed on a delivery edit: it drives stock allocation and visibility,
  which a delivery change must not move. The proforma invoice is untouched by a delivery edit: its amounts do not depend
  on delivery today, since freight and pickup are zero-rate. After the edit commits, `OrderDeliveryEditedEvent` re-drives the order's skipped
  `order.confirmed` row immediately (`HeldSendRedriveService`), and the order checks are recomputed. The manager
  portal order page has a "Delivery" panel for it.

### ERP status derivation by receiving method (owner-approved; the ERP computes it, we only read `status_code`)

The ERP picks the first match in this order: CANCELLED (marked for deletion) > DELIVERED > DELIVERING (`inDelivery`)
> SHIPPING (`hasRealization`) > PICKING (`hasOrder`) > APPROVED > UNDER_APPROVAL. The receiving method is decided only
by `pointOfSaleId` (the shipping address): set = delivery, null = pickup. `deliveryAddress` is printed-document text
and never decides it (#238). The ERP source of truth is its ingestion API design doc, section "Order statuses on the ERP side".

| Status | Delivery (`pointOfSaleId` set) | Pickup (`pointOfSaleId` null) |
|---|---|---|
| UNDER_APPROVAL | under approval, no warehouse order | same |
| PICKING | warehouse order exists, no sale document | same |
| SHIPPING | sale document posted, trip not started | only a partial handover: posted, some line `shippedQuantity < quantity` |
| DELIVERING | trip sheet "in transit" (`inDelivery`) | never (`inDelivery` is always false) |
| DELIVERED | trip sheet "returned" (`delivered`) | sale posted and every line `shippedQuantity >= quantity` |

`APPROVED` does not appear when approval and the warehouse order are created in one posting (the ERP goes straight to
PICKING); history from UNDER_APPROVAL to PICKING is correct. For pickup, DELIVERED means "handed over to the customer";
there is no separate "collected" fact. Verified end to end for delivery on a real staging order (#238).

### Paid amount on the order

`order-changed.paidAmount` (optional; absent = not computed) is stored as `Order.customFields.erpPaidAmount` in minor
units, on both the mivend-order and the external-order path, and is never cleared by an event without it. Stale events
are dropped by the inbox version check upstream, so the stored value follows the latest event (it may decrease if the
ERP corrects it) and the handler needs no comparison of its own. The value is rounded to integer minor units; a
negative, non-finite or beyond-int4 amount is ignored with a log line (the column is int4; a bigint would need a
GraphQL scalar). It is a lower bound: sales documents may post with an empty deal in the ERP.
The order page shows "Paid X of Y" from it (see `docs/payments.md`), or "Paid in full (overpaid by Z)" when X > Y;
lists do not. The field is public read-only: customers see it for orders they can already see.

### Still to verify with the ERP side

- Whether marking an order for deletion also zeroes its reserve in the register automatically (expected: yes,
  "two in one"); if not, B must include A explicitly.

## Historical ERP orders without a mivend `orderUuid` (decided in #215)

Orders created in the ERP before mivend existed keep arriving as `order-changed` without an `orderUuid`.
Today the consumer drops them as a `noop`. Decision: import them as real `Order` rows and mark them as external.

- **Owner marker.** `Order` gets an origin flag (`isExternal`, or `origin` = `mivend` | `erp`), set once at
  creation: an `order-changed` with no `orderUuid` and no local match by `erpOrderId` creates an external order.
  It is not derived from `orderUuid` later, so adopting the order (writing our uuid back) does not lose it.
- **Direct counterparty link.** `Order` gets its own `counterpartyId` (denormalized at creation). Visibility
  (manager scope and the customer's own list) is computed from it, not through `Order -> Customer ->
  Counterparty`. An external order needs no `Customer` (`Order.customer` is nullable).
- **Waiting only for the counterparty.** If the counterparty is not imported yet, the raw ERP id is kept and the
  order is attached when the counterparty arrives (same pending pattern as `assignedManagerId`), instead of
  retrying inside the 24 h inbox budget. No wait for a `Customer` and none for another `order-changed`.
- **Rules by owner.** External orders are read-only for mivend for now: no reserve release/matching from
  `order-changed`, no reserve deadline auto-cancel, no `cancel-requested`, no customer-facing mutations, skipped by
  customer notifications/emails that assume `order.customer`. Managing them is deliberately later.
- **Credit control: no change.** The open deferred exposure counts only mivend deferred payments not yet
  reflected in the ERP balance; external orders have no mivend payment and are already in the ERP balance.
- **Data.** `order-changed` carries the full order snapshot since event-contracts 0.62.1 (document date, currency,
  totals, VAT, line price/amount, linked documents). A historical order's `status` may be an empty string, not an error.
- **Vendure state.** Created directly in the Vendure state matching `erpStatus` (no state-machine transitions);
  an `OrderProcess` guard (same idea as `ReplicaOrderProcess`) rejects every transition of an external order.
- **Import mapping.** Customer is taken from `customerId` (`Counterparty.erpId`; `organizationId` is the seller
  organization). An empty or non-derivable status gives `erpStatus = CONFIRMED`. Quantity is converted to the
  base unit and stored in Vendure's integer line quantity (see docs/order-flow.md, fractional quantities); lines
  with an unknown product are skipped and the order total comes from `totalAmount`; such an order is flagged
  `externalLinesIncomplete` (cleared when a later event resolves every line) and the skipped count is logged.
- **Status is forward-only.** An existing external order follows the same rule as a mivend order: `erpStatus`
  and the Vendure state only advance (`canAdvanceErpStatus`), `CANCELLED` is left only by a posted sale (a `shipped` or `delivered` status), and an event without
  status facts leaves both untouched (it still refreshes the raw status, document number and totals). A sparse
  event never clears a known counterparty or document number.
- **Branch.** The order copies `Counterparty.branchId` (also when the counterparty is attached later); a
  counterparty without a branch leaves it empty, which follows the temporary branch-less carve-out of #123.
- **Reconciliation.** Pending counterparties are also attached by a scheduled, idempotent task (and once at
  worker bootstrap), not only by `CounterpartyCreatedEvent`.
- **No access by code.** An external order has no customer, so the Shop API `order(id)` returns nothing and
  `orderByCode` is denied for it (also for anonymous callers inside the default access window); it is listed
  only through `myOrders`.
- **Visibility.** All portal users of the counterparty see its external orders (they have no author user);
  managers by the usual scope. The storefront "my orders" list shows them in the same list with a "from ERP"
  badge and a source filter, without actions (no cancel, no repeat).
- **Guards by flag.** Skip external orders in anything that assumes `order.customer`: proforma invoices, reserve, moq,
  price resolution, replication, notifications. `order-submitted` already skips an order without a customer.
- **Open for later.** Writing a mivend `orderUuid`/number back to the ERP needs a new event type
  (`confirmed` would register a duplicate) and an ERP-side change; not required for showing history.
- **Migration.** Backfill `counterpartyId` on existing orders from their customer's counterparty.

## Known approximations

- Migration `1791509000000` backfills the history entry of the current status with the order placement time, so it
  is approximate for old orders.
- The submit event's `deliveryAddress` is the address snapshotted on the order at placement (`customFields.deliveryAddress`, #245); a later edit of the point does not change it. `pointOfSaleId` is read from the point at submission.

## Settlement documents (receivables history, #224)

Documents that form a customer's receivables (sales, payments, returns, corrections) arrive on two streams
(event-contracts 0.65.0): `erp.settlement-document.events.v1` and
`erp.settlement-balance.events.v1`. Contract source: upstream#195.

- **Entities (ERP-owned).** `SettlementDocument` (key: the document uuid, never the number) -> `SettlementEntry`
  (one per organization/counterparty/contract triple, signed amount) -> `SettlementOrderLink` (order uuid, amount).
  Not the `documents` plugin Document and not the proforma invoice. Amounts are stored as integer minor units.
- **Idempotency.** A re-sent version replaces the whole entries array; stale versions are dropped; `isDeleted`
  voids all entries; an unknown uuid with `isDeleted` is a no-op; a cleaned document that changes again is upserted.
  Versions compare as time when both are ISO dates, as integers when both are numeric, otherwise as strings.
- **Empty entries.** A live (not deleted) document with an empty `entries` array replaces the stored entries with
  none: the document stays, with no register effect.
- **Invalid entries.** A live document with an entry missing organization/counterparty/contract or with a
  non-numeric amount is not a no-op: the inbox row fails at once with the reason (dismissable, #212).
- **Order link.** Only by the document's own `order_links`; never inferred, and never from `orderDebt`,
  `shippedQuantity` or `paidAmount`. A document without an order is valid and is shown by counterparty/contract.
- **Balance.** `SettlementBalanceChanged` per (organization, counterparty, contract) is a reconciliation fact; the
  balance is never summed from documents. Overdue aging (FIFO) is computed in mivend from `due_date` or the
  the payment term (general `Counterparty.paymentDelayDays`, own `debtDaysLimit` for an individually controlled contract; no term = no due date, nothing overdue; see docs/payments.md "Payment term (days) vs amount limit").
- **Corrected balance.** After an unposting/deletion Integration Service may send a corrected balance event that
  changes only `closing_balance` (`opening_*` stay; a triple missing from the register becomes 0). Then
  `closing = opening + sum(entries)` may temporarily not hold: `closing_balance` is authoritative, never reject or
  alert on that mismatch. Versions are monotonic per document and per triple.
- **Pending.** An entry whose contract/counterparty is not imported yet waits and is attached later.
- **Customer view (reference-driven, #227).** A separate storefront section ("Account statement", own menu item)
  with balance cards (opening, current from `closing_balance`, overdue), type chips, filters by
  contract/organization/period/number, built on the standard ui-kit controls. A "Reconciliation acts" menu item
  exists with a "not implemented yet" page; acts themselves are #226.
- **Visibility rule (fail closed).** A document entry is shown only when (1) its `documentType` exists in the
  `settlement-document-type` reference (`SettlementDocumentTypeChanged`, key = `documentType`) with
  `customer_visible = true`, and (2) its contract is a customer contract (`ContractChanged.is_customer_contract`,
  absent = no) and is imported. A balance card needs only (2). Everything else is hidden. The classification
  is owned by the ERP side; mivend never hard-codes type names or contract kinds and has no admin whitelist.
- **Categories.** The chip and the row category come from the reference `category` (free string owned by the ERP:
  sale, payment, return, correction, bonus, other); an unknown value is shown under `other`. The label comes from
  the reference, not from the document (a retro-bonus accrual document carries a wrong ERP synonym). A retro-bonus
  accrual arrives as a settlement document (category `bonus`); `GrantedRetroBonusChanged` is informational only and
  must not be added to the balance.
- **Reference lifecycle.** Upsert by `documentType`, version guarded, idempotent; a type missing from the
  reference is hidden until it arrives (Integration Service auto-registers a new type as `other`, not visible).
- **Open owner decision (role gating).** Settlement documents and balances are visible to every user of the
  counterparty; which of the customer's employees may see receivables is not decided yet, so the code does not
  gate by portal role.
- **Retention cleaner.** Scheduled and idempotent; removes only explicit ERP-owned rows outside the window of their
  triple (`opening_date`) plus a period set in the Vendure admin dashboard (default 12 months); never a row linked to an order or
  payment still open in mivend. A tombstone (`isDeleted`) is kept for twice that period so a late older version
  cannot resurrect it. Each run logs the count of documents whose triple has no balance fact (never removed).
- **Reconciliation.** A scheduled, idempotent task (and once at worker bootstrap) attaches pending entries and
  balances (counterparty, contract) and order links (by ERP order id or order uuid, including a mivend order
  created after the document arrived), in addition to the event-driven attach.

## Deliberately out of scope (open questions)

- Contracts with dedicated sub-limits (amount, term) inside the total credit limit, and contracts
  restricted to brands or positions. Credit limits stay counterparty-wide (see #48).
- Letting the customer choose the contract, or splitting one customer order into several ERP orders
  per contract.
- A full Seller entity with its own warehouses, offers and delivery terms (#47).
