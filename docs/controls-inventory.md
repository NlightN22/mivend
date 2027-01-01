# Controls inventory (#241)

What is still outside the policies: `docs/controls-outside-policies.md` (#463).

Every control that exists in the code today, classified against `docs/checks-and-policies.md`.
Order controls were migrated in #241 (state per row below); the manager controls are #242.
Rule text of a concrete control stays in its domain doc; this file only classifies.

Status values: **provider** (in the framework), **migrated** (was a guard or a flag, now a provider and
policy rows, #241), **open** (not migrated yet, issue linked), **stays outside** (a guard that is not a business
control, reason given).

## Order subject

| # | Control (code today) | Where it runs | On failure now | Target `code` / stages | Target default | Status |
|---|---|---|---|---|---|---|
| 1 | Contract with the storage organization (#237) | providers in `erp-integration` | `hold` at `pre-reserve` and `pre-send-to-erp`, `warn` at `checkout` and `on-edit` | `erp.contract-with-storage-organization`, all order stages | as left | provider |
| 2 | Organization stock (#237) | providers in `erp-integration` | `warn` | `erp.organization-stock` | `warn` | provider |
| 2a | Order date outside the contract term (#469) | provider in `erp-integration` | `warn` | `erp.order-date-in-contract-term`, all order stages | `warn` | provider |
| 2b | Contract without a confirmed signed copy (#548 B) | provider in `erp-integration` | off; when a policy row turns it on: `hold` at `pre-reserve` and `pre-send-to-erp`, `warn` at `checkout` and `on-edit` | `contract.signed-copy-required`, all order stages | as left | provider |
| 3 | Variant without a seller organization (#201) | provider `order.line-without-organization` (plugin-acquiring); `organizationOrderGuard` only stamps; the reserve keeps its `findErpExportGaps` gate | finding; checkout is not refused. A staff add of an article into an already placed order (`addOrderLineBySku`, `orderLineQuote`) is refused by the manager check `manager.line-without-organization` (stage `add-line`, default `block`, #463) when the article has no seller organization, because the immediate proforma reissue cannot run without it | `order.line-without-organization`: `checkout` warn, `pre-reserve` hold, `on-edit` warn | as left | migrated |
| 4 | No usable order contract (#205) | provider `order.contract-unresolved` (plugin-acquiring); `contractOrderGuard` only stamps | finding; checkout is not refused | `order.contract-unresolved`: same stages and `pre-send-to-erp` hold (hard) | as left | migrated |
| 5 | ERP export data gaps: customer id, product id, warehouse id | provider `erp.export-data-missing` (plugin-reservation); `findErpExportGaps` stays as the reserve's transactional gate | finding; the reserve still refuses an unexportable order | `erp.export-data-missing`: same stages | as left | migrated (hard gate stays) |
| 6 | Quantity multiplicity (#103, #219) | provider `order.multiplicity` (plugin-moq); the interceptor and the line editor read the `cart` policy; the reserve keeps its defense-in-depth check | cart: quantity refused when the policy blocks; findings otherwise | `order.multiplicity`: `cart` block, `pre-reserve` hold, `on-edit` warn; all off by default, a branch override turns it on | as left | migrated |
| 7 | Warehouse stock at reserve | `reserveOrder`; free stock also computed by `OrderLineAvailabilityService` (#233) and ATP | reserves what is free (#437), see row 7a | the order page describes it (`erp.organization-stock` and the availability columns); the reserve gate stays | n/a | stays outside (hard transactional gate) |
| 7a | Warehouse stock shortage shown on the order (#463) | provider `order.warehouse-stock` (plugin-reservation) | `warn` | `order.warehouse-stock`: checkout, pre-reserve, pre-send-to-erp, on-edit | `warn` | provider |
| 8 | Credit limit exceeded (#222); also the term control (any overdue debt, #449), same provider, same hold, one request kind | provider `credit.limit` (plugin-deferred-payment); the placement decision reads the `checkout` policy of the order's branch; the customer's explicit acknowledgement step is unchanged | `hold`: manager confirmation; `warn`/`info`: `erp-now` after the acknowledgement; disabled: no limit control | `credit.limit`: `checkout` hold, `on-edit` warn | as left | migrated |
| 8a | Price below or without floor awaits approval | provider `order.price-approval` (plugin-external-approvals), `pre-send-to-erp` | the send is held | `order.price-approval`: `hold`, hard | as left | migrated (#463) |
| 8b | Manual discount awaits approval | provider `order.discount-approval` (plugin-external-approvals), `pre-send-to-erp` | the send is held | `order.discount-approval`: `hold` | as left | migrated (#463) |
| 8c | Credit limit or overdue awaits approval | provider `order.credit-approval` (plugin-external-approvals), `pre-send-to-erp` | the send is held | `order.credit-approval`: `hold`, hard | as left | migrated (#463) |
| 8d | Unpaid prepayment order | provider `order.prepayment-unpaid` (plugin-external-approvals), `pre-send-to-erp` | the send is held | `order.prepayment-unpaid`: `hold` | as left | migrated (#463) |
| 9 | Freight needs an active trading point | provider `delivery.freight-trading-point` (plugin-freight-shipping) | finding; the order is accepted and held, only a foreign point is refused (#463) | same stages as row 3 and `pre-send-to-erp` hold (hard); a customer-added point the ERP has not confirmed is judged by `delivery.freight-point-unconfirmed` (hold at `pre-reserve` and `pre-send-to-erp`, warn on edit) | as left | migrated |
| 10 | Staff confirmation hold | `OrderChecksService.isHeld`, `OrderSendHoldService` | n/a, consumer of policies | part of the framework | n/a | provider (framework) |
| 11 | ERP rejects a registered order (#204) | inbound ERP result handling | order marked rejected, shown on the order | later: finding `erp.registration-rejected` (display only) | `info` | stays outside for now (an inbound fact, not a pre-check) |
| 17 | Removed in #437: the discount over the employee's limit is judged by the external `discount.above-limit` approval (hold before the ERP send), no local check; the `DiscountLimit` table, API and right are dropped | n/a | n/a | n/a | n/a |

## Manager subject (#242)

| # | Control | Where | On failure now | Target | Status |
|---|---|---|---|---|---|
| 12 | Removed in #357: every manual reservation term is the external `reservation.extension` approval; the per-role limit, its check and table are dropped, no local refusal by ceiling | n/a | n/a | n/a | n/a |
| 13 | Credit-term limit (days, amount), gate hard-codes the `department-head` role | approvals service kind `credit.term-extension` (#437); the route table and its thresholds live there, the local check and policy are removed | the approvals service decides, no local decision | none locally (`CreditTermLimit` per role stays as role data, unused by the route) | done (#437); rows filed before stay on the internal workflow |
| 14 | Price adjustment below the floor price (no floor = approval) | provider `manager.price-adjustment-floor` (plugin-price-entry); `PriceAdjustmentService` evaluates it; the gate service is gone | policy `require-approval` (default): approval request | `manager.price-adjustment-floor`, stage `adjust-price` | done (#242) |
| 15 | Discount grant needs justification and approval | `DiscountGrantService`; special terms name a partner and counterparties (#544) and go to the external `discount.grant` approval (#437); a company-wide discount is a marketing activity (scope all customers), approved once per version as `marketing.activity` (#440) | justification missing = validation error; a login without an ERP id cannot file; the approval chain is judged by the approvals service (limit table) | the consequence is `require-approval`; an approval that ends after `validTo` creates no grant | stays outside (input validation) + executor |
| 16 | Removed in #437: the discount over the employee's limit is judged by the external `discount.above-limit` approval (hold before the ERP send), no local check; the `DiscountLimit` table, API and right are dropped | n/a | n/a | n/a | n/a |

## Guards that intentionally stay outside

These protect data ownership or the legality of a state transition, not a business rule a manager
should be able to relax. No finding, no policy.

| Guard | Why it stays |
|---|---|
| `externalOrderProcess`, `isExternal` refusals in reserve, edit and proforma issuing | the ERP owns the order |
| `ReplicaOrderInterceptor` / `replica-order.guard` | a replica is read-only for humans, sync owns it |
| `decideCancellation`, `decideEdit` (`order-cancellation.decision.ts`), `order-line-edit.guard` | state-transition legality (cancel and edit share one stage-facts rule) |
| Portal binding needs a unique inn (#225): empty inn, or another active counterparty with the same normalized inn and a live portal Customer, refuses `activateCounterpartyPortalAccess`, the bulk toggle and `assignCustomerToCounterparty` (`counterparty-inn-guard.ts`, lock `counterparty-inn:<digits>`). Staff find cases by the `innStatus` field / list filter; the one-off report is `infrastructure/scripts/report-inn-duplicates.sql` | a data requirement for binding, like the phone/email gate; the fix is in the ERP, not a manager waiver |
| Portal binding needs a current partner (#471): a new, restored or re-bound portal login is refused for a counterparty with no open partner link to a non-retired partner (`PortalPartnerGate`, skip code `no_partner`, link lock `partner-link:<id>`); existing logins are not touched | a structural precondition of the client model (ADR-001), like the inn guard; the fix is a partner, not a manager waiver |
| Proforma issuing preconditions (not external, not cancelled, placed) | state legality |
| `packagesOnly` (`BranchSettings`) | selects the selling unit; it changes what is offered, it produces no finding |
| `prepaymentReserveDays`, `prepaymentMaxReservationDays`, `deferredMaxReservationDays`, `proformaPaymentTermDays` | parameters, not controls |
| Credit limit recompute, reservation expiry, held-send sweep | background jobs |

## Manager-portal toggles (moved into "Controls and policies" in #241)

| Toggle (was) | Is now | Note |
| --- | --- | --- |
| `BranchSettings.enforceMultiplicity` | branch override of `order.multiplicity` (`cart`, `pre-reserve`, `on-edit`) | migration `1791519000000` carries the data; the branch settings form only points to the tab |
| `BranchSettings.allowExceedingCreditLimit` | branch override of `credit.limit` at `checkout` (`warn` = was on, `hold` = was off) | same migration |
| Role editor: credit-term limit | stays data per role | it no longer drives a route (#437); the reservation extension limit is removed (#357) |
| Stay in branch settings | `packagesOnly`, `prepaymentReserveDays`, `prepaymentMaxReservationDays`, `deferredMaxReservationDays`, `proformaPaymentTermDays`, default/visible price types and warehouses | parameters and scope defaults |

## Hard guards outside policies

- **No order under an inactive counterparty** (#330): `InactiveCounterpartyOrderInterceptor` (adding an item or raising a quantity) and `inactiveCounterpartyProcess` (placement to `ArrangingPayment` and payment), both in `plugins/erp-order/src/inactive-counterparty-order.ts`, shop API only. They refuse with the stable code `error.counterparty-inactive`, which the storefront shows translated (`cartErrors.counterpartyInactive`, ru and en). It is a fact about the ERP master that no role may waive, so it is a guard like the external-order and hidden-category ones, not a policy row. Lowering or removing lines, later states, cancellation, ERP-imported orders (`isExternal`) and orders already placed are never touched; the counterparty is read fresh, so a reactivated one orders normally again. Staff acting as a customer is refused earlier by `ACTING_COUNTERPARTY_INACTIVE`.

## Duplicates

- **Contract** and **organization**: the guards no longer refuse and only stamp; the reserve's
  `findErpExportGaps` stays as a transactional gate and the providers describe the same facts for the
  manager. One lookup (`order-contract-resolution`) serves the guard and the provider.
- **Multiplicity**: the cart interceptor, the line editor step and the reserve check all call
  `PackagingPolicyService.requiredMultiple`; the provider calls it with the rule assumed enforced.
- **Stock**: the reserve check, `OrderLineAvailabilityService` and ATP share `freeQuantity`; the reserve gate
  stays (a hard, race-safe barrier), the page only describes it.

## Owner decisions (#241)

- **Branch scope**: a `branchId` dimension on `check_policy` (a branch row overrides the global row).
- **Reserve stock** stays a hard transactional gate; guards that refused checkout no longer do.
- **Credit limit** only informs the customer and the manager: no new consequence and no new confirmation step;
  the existing acknowledgement step is kept.
- **No block at customer checkout**: `block` exists for the order subject at `cart` only (a quantity refused when
  added); the four ERP-oriented controls (organization, contract, ERP data, freight) warn at checkout and hold
  at the manager stage, and show in the manager order page.
- **Manager-action checks and basic approvals**: #242. Only basic client-manager approvals; complex routes may
  move to an external approvals system later.

No control is left unclassified; a new one found later is added to this table when it is added to
the code (the `checks-policy` skill, step 3).
