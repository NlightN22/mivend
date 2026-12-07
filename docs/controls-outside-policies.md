# Controls outside the check policies (#463)

Inventory of restrictions and warnings not governed by a check policy, from a static read of the code on
2026-12-04. Not verified live; line numbers drift. The classified, migrated controls are in
`docs/controls-inventory.md`. "Move" rows wait for the owner's decision before any behaviour changes.

## Server

Paths are under `packages/plugins/` unless noted.

| # | Place (file:line) | Effect on user | Policy? | Recommendation |
|---|---|---|---|---|
| 1 | `apps/server/src/vendure-config.ts:598` (core default `arrangingPaymentRequiresStock`, not overridden); `erp-integration/src/branch-stock-location.strategy.ts:28`; `handlers/product.handler.ts:467` (`trackInventory TRUE`) | Core caps cart add/adjust to free stock (`InsufficientStockError`) and refuses checkout when short. Inferred from code, not run live | Yes: ordering above stock is allowed, `order.warehouse-stock` at `cart` is the control (#463) | Done |
| 2 | `erp-integration/src/order-submitted.builder.ts:76-81`; `external-approvals/src/order-floor-guard.service.ts` | Line below or without floor price: placement goes to manager, ERP send skipped until approved (also `deferred-payment/src/credit-placement.service.ts:95`) | Yes: the ERP send is `order.price-approval` (#463) | Done for the send; placement routing unchanged |
| 3 | `order-submitted.builder.ts:79`; `external-approvals/src/order-discount-guard.service.ts` | Manual line discount: send held until approval or "not required" | Yes: the ERP send is `order.discount-approval` (#463) | Done for the send; placement routing unchanged |
| 4 | `order-submitted.builder.ts:86`; `external-approvals/src/order-payment-guard.service.ts` | Prepayment order not sent until paid in full or approved | Yes: the ERP send is `order.prepayment-unpaid` (#463) | Done for the send; placement routing unchanged |
| 5 | `order-submitted.builder.ts:83`; `order-credit-guard.service.ts`; `deferred-payment/src/placement-policy.ts:57` | Over limit or overdue: manager route, send held | Partly: the ERP send is `order.credit-approval` (#463); the placement route is still hardcoded | Move: honour the consequence, default hold |
| 6 | `external-approvals/src/{floor,discount}-facts.service.ts` (~l.74-90); `credit-facts.service.ts:129` | No assigned manager, initiator or product ERP id: order stuck in `NEEDS_MANAGER_DECISION` | Yes: held at send by the approval checks (#463) | Done |
| 7 | `external-approvals/src/approval-state.ts:29`; `order-approval-aggregate.ts:54`; `reservation/src/reservation.service.ts:86-88` | Pending, rejected, returned, cancelled or failed approval: reserve refused, send skipped | No | Keep: state legality of an external decision. The triggers (rows 2-6) move |
| 8 | `erp-order/src/freight-point.guard.ts:38-52` (registered `erp-order.plugin.ts:288`) | Courier order without usable trading point: placement and payment refused | Yes: `delivery.freight-trading-point` holds; only a foreign point is refused (#463) | Done |
| 9 | `freight-shipping/src/freight-eligibility-checker.ts:19-24` | Courier method hidden if the counterparty has no visible point | Yes: `delivery.freight-trading-point` holds; only a foreign point is refused (#463) | Done |
| 10 | `erp-order/src/placement-denormalize.process.ts:15`; `erp-order.service.ts:109` | No servicing branch: placement refused | No | Keep: integrity (allocation and routing need a branch). Owner confirm |
| 11 | `access-control/src/hidden-category-order.interceptor.ts:27,40`; `hidden-category-order.process.ts` | Customer cannot add, increase, place or pay a hidden-category product | No | Keep: visibility permission. Owner confirm |
| 12 | `moq/src/multiplicity-order.interceptor.ts:27-60` | Cart quantity refused when not a multiple | Yes for multiplicity (`order.multiplicity` cart). No for the whole-pack step (`packagesOnly`) | Keep policy part; move or owner-keep the pack step |
| 13 | `reservation/src/reservation.service.ts:154`; `reservation-preflight.ts:8` | Reserve fails on a non-multiple line | Partly: reads the `cart` policy, ignores `pre-reserve` | Decided (#463): the gate inherits the one pack policy (the `cart` row of `order.multiplicity`, no separate `pre-reserve` rows); a refused reserve is recorded on the order and the manager is notified (`reservation-refused`) |
| 14 | `reservation/src/order-line-add.service.ts:58`; `order-line-edit.service.ts:273` | Staff add or quantity change refused on non-multiple | Partly (`cart` policy or pack setting; `on-edit` warn ignored) | Decided (#463): the same single pack policy governs the staff edit; the refusal is shown to the staff member at once, so no notification |
| 15 | `reservation/src/reservation.service.ts:172` | Reserve fails: missing customer, contract, product or warehouse ERP data | No (`erp.export-data-missing` runs in parallel) | Keep: integrity (unexportable). Owner decision per #241 |
| 16 | `reservation/src/soft-reservation.service.ts:50-74` | Soft hold silently not created (multiplicity, export gaps) | No | Follow rows 13 and 15 |
| 17 | `reservation/src/order-line-add.service.ts:48`; `order-line-quote.service.ts:75` | Staff cannot add or quote an article with no customer price. Shop cart has no such refusal: `apps/server/src/customer-price-calculation.strategy.ts` falls back to list price silently | No | Move: check, block on-edit. Owner decides on the shop fallback (warn) |
| 18 | `reservation/src/order-line-add.service.ts:50`; `order-line-quote.service.ts:77` | Staff cannot add or quote an article with no seller organization | No (`order.line-without-organization` warns/holds) | Move: block on staff add. Reason today: proforma reissue needs it |
| 19 | `erp-integration/src/order-checks/order-send-hold.service.ts`; `reservation.service.ts:137-142` | Held order waits; manual reserve refused; failing check holds | Yes | Keep (framework) |
| 20 | `order-submitted.builder.ts:97,107` | No counterparty or active contract: send skipped; not in the redrive reason list | Yes: `order.contract-unresolved` and `erp.buyer-counterparty-missing` hold at `pre-send-to-erp` (#463); the builder keeps its guards as a backstop | Done (the warehouse and product parts of `erp.export-data-missing` stay out: row 21) |
| 21 | `order-submitted.builder.ts:116,166` | No ERP warehouse or unbuildable lines: send skipped; not redriven | No | Keep: integrity (payload impossible); surface as a hold finding. Owner confirm |
| 22 | `order-submitted.builder.ts:208` | Courier order without a point: send skipped, redriven | Yes: `delivery.freight-trading-point` holds at `pre-send-to-erp` (#463) | Done |
| 23 | `order-submitted.builder.ts:209` | Customer-added point not yet confirmed by ERP: send waits | No | Move: hold (ERP id remains a hard fact) |
| 24 | `erp-integration/src/order-checks/point-confirmation-expiry.service.ts:80` | Row 23 order auto-cancelled after reservation days, or staff notified | No | Move the consequence to policy, or owner keeps as lifecycle timer |
| 25 | `reservation/src/held-order-expiry.service.ts` | Never-reserved held order auto-cancelled after reservation days | No | Owner decision: lifecycle timer; policy if expiry should be switchable |
| 26 | `reservation/src/reservation-days-ceiling.ts:38` | Manual reserve or extension above max days refused; automatic TTL silently cut | No (branch setting; inventory calls it a parameter) | Move: check, block, limit stays a setting |
| 27 | `reservation/src/reservation-extension.service.ts:51` | Extension above role limit refused | Yes (`manager.reservation-extension-days`) | Keep |
| 28 | `price-entry/src/price-adjustment.service.ts:63-96` | Manager price below floor: blocked or needs extra right | Yes (`manager.price-adjustment-floor`) | Keep |
| 29 | `price-entry/src/order-line-discount.service.ts:47,59` | Staff can only reduce a line discount, never raise it or go above reference | No | Move: manager check, block |
| 30 | `price-entry/src/discount-grant.service.ts:64`; `discount-grant-work-request.service.ts:41,60` | Grant refused without justification or ERP id; max counterparties | No | Keep: required input / approval integrity. Max count: owner |
| 31 | `reservation/src/order-line-edit.guard.ts:46-75`; `order-cancellation.decision.ts:602` | Line, delivery, discount edits refused: not placed, external, cancelled, shipped, warehouse started, sent to ERP | No | Keep: state legality |
| 32 | `reservation/src/order-line-edit.service.ts:246` | Cannot remove the last line | No | Keep: integrity |
| 33 | `reservation/src/order-line-edit.service.ts:89`; `order-line-add.service.ts:62` | Max 1,000,000 per line | No | Keep: sanity bound |
| 34 | `reservation/src/order-line-stock-sync.service.ts:93` | Edit refused for a line allocated across several locations | No | Keep: integrity (core release accounting) |
| 35 | `reservation/src/order-cancellation.decision.ts:56-70`; `order-cancel-entry.result.ts:37` | Cancel refused: shipped, in progress, paid, ERP-rejected | No | Keep: state legality |
| 36 | `reservation/src/reservation.service.ts:118-124` | Reserve refused: external, empty or cancelled order | No | Keep: ownership/state |
| 37 | `reservation/src/order-contract.service.ts:63-74` | Contract change refused: unusable, ERP-registered, active reservation | No | Keep: state legality |
| 38 | `reservation/src/order-delivery-edit.service.ts:55,109` | Courier edit needs the client's own point | No | Keep: integrity |
| 39 | `erp-order/src/external-order.guard.ts:7`; `sync/src/replica-order.guard.ts:25-60` | ERP-owned and replica orders read-only | No | Keep: data ownership |
| 40 | `acquiring/src/offline-terms-handler.ts` and `online-payment/src/online-stub-handler.ts:57` (split) | Payment declined if organization split fails while `organizationSplitEnabled` | No (global setting) | Move: block at checkout, or owner keeps (integrity) |
| 41 | `online-payment/src/online-stub-handler.ts:84` | Card payment declined if the payable amount changed | No | Keep: integrity |
| 42 | `acquiring/src/proforma-invoice-issuing.service.ts:78-84` | No proforma for external, cancelled or unplaced order | No | Keep: state legality |
| 43 | `acquiring/src/proforma-invoice-withdraw.service.ts:39-66` | Withdraw refused: old version, paid, payment in progress | No | Keep: financial integrity |
| 44 | `acquiring/src/payment-attempt.service.ts:97-135` | Payment refused: cancelled or non-payable document, organization or currency mismatch (reconciliation issue) | No | Keep: financial integrity |
| 45 | `acquiring/src/contract-proforma-invoice.ts:27` | Contract proforma amount cap | No | Keep: sanity bound, owner confirm |
| 46 | `external-approvals/src/prepayment/prepayment-approval.service.ts:43-51`; `resend/approval-resend.service.ts:28` | Manual approval request/resend refused: cancelled, no manager, not unpaid prepayment | No | Keep: state legality |
| 47 | `counterparty/src/counterparty-portal-access.service.ts:203-219`; `counterparty-inn-guard.ts` | Portal activation refused: inactive, no phone/email, no or duplicate INN, already linked | No | Keep: data requirement (inventory "stays outside") |
| 48 | `acting-session/src/acting-eligibility.service.ts:62-93` | Acting as customer refused: inactive, no portal access, foreign point | No | Keep: access legality |
| 49 | `acting-session/src/acting-limit.service.ts` | Over the session cap, oldest sessions are ended | No | Keep: security parameter |
| 50 | `notification/src/client-notification.service.ts:60` | "Too many notifications" rate limit | No | Keep: abuse limit |
| 51 | `apps/server/src/vendure-config.ts:598` (core defaults, 999) | Order item and line limits | No | Keep: sanity bound, owner confirm for B2B volumes |
| 52 | `reservation/src/order-warehouse-stock.check.ts:5`; `allocate-reservation` logic in `reservation-allocation.ts` | Short stock at reserve: partial reserve, warning | Yes (`order.warehouse-stock`) | Keep; only the portal colour/note should follow it |

## Portals

S = `packages/storefront/src`, M = `packages/manager/src`, U = `packages/ui-kit/src/components`.
Rows 21 and 27 (warehouse shortage) are addressed by the check `order.warehouse-stock`.

| # | file:line | Frontend condition | What the user sees | Recommendation |
|--|--|--|--|--|
|1|U/MvProductCard/MvProductCard.vue:112,244; U/MvProductRow/MvProductRow.vue:145,295|stock level `out` (missing/unknown level also counts as out)|Customer gets no add-to-cart control in lists|Done (#463): stock no longer removes the buy control|
|2|S/pages/catalog/ProductBuyPanel.vue:152|`stockVariant === 'out'`|Add to cart disabled on product page|Done (#463): stock no longer removes the buy control|
|3|S/pages/cart/CartSummary.vue:29-47|any line `availableForOrder === false`|Checkout button disabled for the whole cart, "blocked" text|Check `order.line-unavailable` (cart/checkout); server must enforce the same|
|4|S/pages/cart/CartItem.vue:142-147; CartItemList.vue:30-35,108|same flag|Red "unavailable" badge, separate blocked group|Render finding of #3; tone from consequence|
|5|S/stores/checkout.ts:89-99; S/stores/cart.ts:357-367|delivery type not eligible, or courier without a trading point|Blocker text/error toast, placement stops|Check (extend `delivery.freight-trading-point` to checkout); eligibility itself stays Vendure|
|6|S/pages/checkout/DeliverySelector.vue:37,44-46,59|method not in eligible list; courier unavailable is always explained as "needs a point"|Card disabled|Keep disabling (server eligibility); reason should come from the server/finding|
|7|S/stores/checkout.ts:49-55; S/utils/checkoutPolicy.ts:29-34; CheckoutSummary.vue:159|server `acknowledgementRequired` and form is not card|Place button disabled until checkbox ticked|Return as a `credit.limit` finding per payment form; card exemption belongs on server|
|8|S/utils/checkoutPolicy.ts:36-45; CreditLimitNotice.vue:9-28|client derives "waits for manager" from limitControlled + !allowExceeding; overdueOnly at stores/checkout.ts:46|Warn-coloured notice, limit or overdue wording|Server returns the consequence (`credit.limit`, checkout, already has a policy)|
|9|S/pages/checkout/CheckoutSummary.vue:35-43,116-131|own overLimit = shippable - available; own shortage compare|"Over limit" amount highlighted, shippable line|Amounts from finding facts; highlight tone from consequence|
|10|S/pages/checkout/OrderCreatedPage.vue:58-69; useOrderCreated.ts:66-70|payment public flags|Hand-set `warning` notices (limit, overdue, awaiting)|Keep a soft note (customers see no internals); flags should derive from stored findings/policy|
|11|S/composables/productQuantity.ts:23-61; useSalesUnit.ts:19-47|client mirrors plugin-moq multiple and packs-only; rounds quantity up|Stepper step forced, quantity silently raised|Server returns the required step from `order.multiplicity` cart policy; pack-unit conversion stays (packagesOnly is a parameter)|
|12|S/pages/orders/useRepeatOrder.ts:48-51|rounds repeated quantities to whole packs|"N rounded up" in result|Same server step as #11|
|13|S/pages/proforma-invoices/ProformaInvoiceRow.vue:43-48; ProformaInvoiceDetailPage.vue:27-31,89|own payability: not cancelled, not contract kind; superseded/paid not excluded here; the two views differ (disabled vs hidden)|Pay button hidden or disabled|Keep as state legality, but server returns one `payable` flag with reason|
|14|S/pages/checkout/TradingPointModal.vue:28; selectableTradingPoints.ts:2|only `isActive` (manager also requires customerStatus active, see #31)|Points silently missing from choice|Server returns usable points (one rule); not a soft policy|
|15|S/utils/creditLimit.ts:2-6; pages/account/BalancePage.vue:32-34; BalanceRestrictions.vue; balanceView.ts:95-99|hardcoded: less than 20% limit left|"Nearly used" restriction note|Done (#463): one configurable threshold, yellow from it, red above the limit|
|16|S/pages/account/BalanceLimit.vue:81; balanceView.ts:83-91|same threshold per contract, debt recomputed client-side|Warning pill "nearly used"|Done (#463): one configurable threshold, yellow from it, red above the limit|
|17|S/pages/account/AccountTradingPointInfo.vue:14-17,72-85|same threshold|"Almost reached" notice; a warning icon shows even in the else branch|Done (#463): one configurable threshold, yellow from it, red above the limit|
|18|S/pages/account/balanceView.ts:58-60; BalancePayments.vue:59|dueDate < browser now|Hand-set `danger` "overdue" pill|Server overdue flag (ERP fact, one clock); tone from `credit.limit` overdue policy|
|19|S/pages/account/contractPayment.ts:11-25; BalancePayPanel.vue:112-117|own overdue sum per contract|Overdue amount highlighted|Server-provided figure; same as #18|
|20|S/pages/settlements/SettlementBalanceCards.vue:31,74; settlementChips.ts:27|overdue > 0 / overdue chip|Orange card label, `danger` chip (two colours for one fact)|Fact is server data; tone from the shared mapping|
|21|M/utils/orderLineProblems.ts:76-91 (+orderLineChecks.ts:73)|own `stockShort` (warehouse < quantity) when no org-stock finding|Warning note/stripe in Available|Replace with existing `order.warehouse-stock` finding; delete own condition (tone already `warn` on this branch)|
|22|M/utils/orderLineRows.ts:83; orderLineProblems.ts:79-94|own `reserveShort`: reserved < needed|"Reserved partly" warning|Check `order.reserved-partly`|
|23|M/utils/orderPanelNotes.ts:50|reservation failure hardcoded as `hold`|Red cell/order notes|Check `order.reservation-failed` with policy (default hold)|
|24|M/utils/orderPanelNotes.ts:75,90|shortfall cuts hardcoded `warn`|Yellow notes|Check `order.line-cut-to-stock` (fact finding)|
|25|M/utils/orderLineProblems.ts:41-46; components/order-detail/OrderLineStockInfo.vue:30|no policy consequence (check disabled/unknown): severity error becomes `block`; fallback `warn`|Red mark without any policy|Server stores/returns the consequence with the finding; remove fallback|
|26|M/utils/findingConsequence.ts:19 vs problemTone.ts:9|`require-approval` badge is `danger`, mark is `orange`|Two colours for one consequence|Derive badge variant from problemTone|
|27|M/components/order-detail/OrderLineStockSources.vue:31,47|own `free < needed`, `stock < needed` highlighting|Short figures painted in the passed tone|Highlight from finding facts/consequence|
|28|M/components/order-detail/OrderContractPanel.vue:56-58,67-70|hand-set `danger` chip for contract-blocked SKUs; own "no contracts" `warning`|Red flag even when policy is warn|Done for the blocked-SKU flag (#463): its tone is the consequence of `erp.contract-with-storage-organization`; the "no contracts" notice takes the tone of the `order.contract-unresolved` finding (a warning while none is stored)|
|29|M/utils/orderDocFlags.ts:19-26; findingConsequence.ts:21,29|"Confirm" offered unless consequence is `block`, though `hold` cannot be waived (#437)|Confirm action on a held cell, server refuses|Done (#463): the flag popover follows the server `orderConfirmability`; a refused confirm is disabled with the reason|
|30|M/utils/canConfirmOrder.ts:14-20; useOrderHeaderCommands.ts:36-55|mirrors reserveOrder refusals (cancelled, empty, external, ERP-registered)|Confirm hidden without reason|Done (#463): the portal mirror is removed; server `orderConfirmability` answers with reason codes|
|31|M/components/order-detail/OrderDeliveryPanel.vue:33-35,41-46|usable point = active and customerStatus active; courier needs point|Points hidden, Save disabled|Required point: keep as input validation; usability from server (`delivery.freight-trading-point`)|
|32|M/pages/orders/OrderDetailPage.vue:55-64; api/orders.ts NON_EDITABLE_ORDER_STATES|own editable states + not ERP-registered|Line, price, delivery editing disappears silently|Keep (legality, `order-line-edit.guard`), but server returns editability + reason|
|33|M/pages/orders/OrderDetailPage.vue:135; OrderContractPanel.vue:22,64|contract locked if any active reservation|Contract select disabled, no reason|Keep (integrity); server returns lock flag/reason|
|34|M/pages/orders/OrderDetailPage.vue:67-74; utils/orderHeaderActions.ts:22-34|"cut to stock" only if some fitting < needed; release/extend only when reserved|Menu items hidden|Keep (action applicability, no consequence)|
|35|M/components/order-detail/OrderLinesTable.vue:63-68,171,208; utils/lineEditPlan.ts:43-47|last line cannot be removed|Delete disabled / hardcoded English error|Keep (integrity invariant); translate the error|
|36|M/composables/useOrderLineAdd.ts:61-66,147-148,192; utils/quantityUnit.ts:14|client multiplicity refusal on quote.multiple; step also at OrderLinesTable.vue:207|Add refused in row, quantity auto-raised|Step is server data; refusal should follow `order.multiplicity` consequence (`on-edit` default is warn)|
|37|M/composables/useReservationActions.ts:61-62|no role limit row: extend hidden|Action missing, no reason|`manager.reservation-extension-days` already covers; show action and the server finding|
|38|M/components/order-detail/OrderLinesTotals.vue:43-64,80|own shippable < total; moves the flag|"Shippable" emphasised, ordered demoted|Keep (presentation of server amounts)|
|39|M/components/order-detail/OrderLinesTotals.vue:65-70,84; OrderOverpaymentNotice.vue:10|paid > total|Hand-set `warning` overpayment notice|Done (#463): check `order.overpaid` (stage `on-edit`, default `warn`); the notice is shown only for its finding and takes its tone from the policy|
|40|M/components/order-detail/OrderHeader.vue:54-59|server booleans creditLimitExceeded/creditOverdue|Always `warning` badges, even if policy is hold|Done (#463): the badge tone is the consequence of the `credit.limit` checkout policy|
|41|M/components/orders/ordersListRows.ts:65-68|same booleans|The list shows flags only as a `+N` count with a text title, so no tone is displayed|Nothing to colour (re-checked in #463); the count stays|
|42|M/components/orders/ordersListRows.ts:71-74; api/orders-list.ts:52-56|reserve failed / any check findings fixed `warning`; view chips own tones (overdue `danger`)|Chips ignore worst consequence|Server returns worst consequence per order; shared mapping|
|43|M/components/orders/ordersListRows.ts:78-79|state PaymentSettled|"Shipment overdue" attention text with no date test|Check `order.shipment-overdue` with a real term|
|44|M/components/orders/ordersListRows.ts:69-70; order-detail/OrderErpRegistration.vue:38-55|ERP rejected / not registered|`danger` / `warning` badges|Rejected: planned `erp.registration-rejected` finding (inventory row 11); not-registered: keep as status|
|45|M/components/order-detail/OrderHeader.vue:29-34,60-62; utils/confirmationHold.ts:29|AWAITING_CONFIRMATION + placement metadata|`warning` badge although consequence is hold|Done (#463): the badge tone is the consequence of the `payment.confirmation.*` placement policy|
|46|M/components/order-detail/ProformaInvoicesPanel.vue:115 (customer: S ProformaInvoiceVersionNotice.vue)|server orderChangedDifference not null|`warning` "order changed" notice|Deferred (#463): no code path sets a proforma invoice to `paid` and prod holds none, so the notice cannot show; add `order.proforma-outdated` together with the flow that sets `paid`|
|47|M/components/order-detail/PaymentReceivedPanel.vue:14-37|manual method + Authorized|`warning` "awaiting payment" + confirm|Keep (payment state, not a control)|
|48|M/components/order-detail/OrderCustomerSummary.vue:33-41|overdue amount > 0|Highlighted overdue sum and days|`credit.limit` overdue finding for tone|
|49|M/components/customers/customersRows.ts:63-66; CustomersListTable.vue:277|hardcoded 70% warn, 90% danger|Coloured credit usage bar|Done (#463): one configurable threshold, yellow from it, red above the limit|
|50|M/pages/customers/CustomersPage.vue:51-79; plugins/counterparty/src/counterparty-credit-queries.ts:21|"risk"/"exceeded" tags hand-set `danger`; server threshold is a hardcoded 80% (differs from 70/90 and storefront 80% used)|Needs-attention panel, KPI caption|Done (#463): one configurable threshold, yellow from it, red above the limit|
|51|M/pages/customers/CustomersPage.vue:41,69; composables/useDashboard.ts:24; components/discounts/discountsRows.ts:32-41|14-day "expiring soon" duplicated in client|`warning` tags/banner/status|Server status only; threshold as setting or `discount.expiring` check|
|52|M/pages/customers/CustomerDetailPage.vue:144-156; customersRows.ts:69-73|innStatus missing/duplicate; `duplicate` is danger in list, warning on card|INN badges|Customer check `customer.portal-inn` (info/warn); binding refusal stays (inventory row 78)|
|53|M/components/customers/CustomerContractsTab.vue:103,189; CustomersListTable.vue:249|active contract without scan|`warning` badge/chip|Check `customer.contract-scan-missing`|
|54|M/components/customers/CustomerTradingPoints.vue:93-102|server defect codes, !customerUsable|`warning` badges, "unusable"|Customer check for trading point defects|
