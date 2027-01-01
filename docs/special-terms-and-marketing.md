# Special terms registry and marketing activities (#487)

How a discount grant becomes a row people can read, publish and explain. Prices and floors stay in `docs/pricing.md`;
the customer-facing sentence is in `docs/commercial-terms-client.md`.

## Special terms registry

- One row per discount grant request (`DiscountRegistryEntry`, a read model on the shared list filter engine). It is
  written at the points where the request changes, never joined from the request at read time.
- Columns snapshot the title, the contract and commitment numbers, the exception reason and the below-floor ask.
  The ask is information only: the floor check never reads it.
- Page: manager portal, Commercial terms, Special terms. The card shows the same fields and the approval state.
- Partner names and the partner filter differ by registry: special terms keep the partners snapshotted at filing
  (visible by price-type scope), marketing reads the current link and names partners only through counterparties the
  user sees. Only `partner in` under `_and` narrows by counterparty visibility; inside `_or` / `_not` it does not.
- A named-customer grant meets the special terms policy: a commitment link or an exception reason is required
  (`manager.special-terms-commitment-required`, default warn). A marketing activity (the only way to give a discount to all customers) skips it.
- Special terms always name counterparties (#544, owner decision): filing or sending a draft with none is refused with `specialTerms.COUNTERPARTIES_REQUIRED`, and the form has no "all customers" option. A company-wide discount is a marketing activity (scope all customers, no commitment level). The ADR boundary (owner, 2026-12-29): special terms and rebates are narrow (chosen partners and counterparties), a larger audience is a marketing activity, and the registers are separate. Rows filed before this stay as they are: they are listed, shown ("All counterparties"), stopped and read like any other.

- The benefit is an additional discount, a final discount from the price list, or a fixed price per unit for chosen
  products or a product group (`docs/pricing.md` "Special terms that set a price"). Marketing activities are
  additional discounts only. The registry has a Benefit column and filter.
- "If the commitment is not met" (do not renew, stop, recalculate, target only) is a stored note shown in the form,
  on the card and at the end of the approver's justification. Nothing executes it (#491).
- The special terms form starts from the partner: a server search, then that partner's counterparties and contract.
  The only counterparty and the only or main contract are filled in. A link from a partner names all of its
  counterparties. Company-wide terms are a separate explicit choice without a partner. The server refuses a named
  counterparty the caller cannot see or that the chosen partner does not hold today.
- The form and the card show, for information only, shipped sales without VAT of the named counterparties for the
  previous period of the same length (ending no later than today) and that turnover times the percent, per currency.
  A manufacturer or category group narrows it; any other group counts all products and says so. Needs
  `ReadAnalytics`. No trustworthy figure reads as unavailable, never zero, and never blocks saving or sending.

- The commitment can be created from the form (right `ManageContracts`, the contract card's own form and mutation);
  it is selected on save and the rest of the form stays.

## Hard caps and commitment level (#537)

A special terms request names a **commitment level**: `none` (no commitments), `own` (our side only, no signed paper from the
customer) or `customer-signed`. Marketing filings carry no level and no caps, even with named customers.

- Caps are rows of `special_terms_limit` (codes `percent-cap.none` 5, `percent-cap.own` 7, `max-months` 3 at migration), edited
  by the right `ManageCheckPolicies` in Settings, Controls and policies. A missing row means no cap. `customer-signed` has no size
  cap and always goes to approval.
- The check `manager.special-terms-cap-exceeded` (stage `file-special-terms`, default consequence block) judges the benefit
  (`approvalPercent ?? percent`; a markup, a missing percent and a fixed price in a draft are not capped) and the period
  (calendar months from `validFrom`). The consequence is the policy row, so a softer policy lets the request through.
  Both the form (`capProblems` in `shared`) and the server (`SpecialTermsCapService`, on file and on draft submit) apply the same rules.
- Level rules: required on submit; `none` must not carry a commitment link; `customer-signed` must; `own` keeps the existing
  commitment policy (link or exception reason). The level `none` is no bypass of that policy.
- Errors are codes `specialTerms.PERCENT_ABOVE_CAP:<cap>`, `TERM_ABOVE_MAXIMUM:<months>`, `COMMITMENT_LEVEL_REQUIRED`,
  `COMMITMENT_LEVEL_NONE_WITH_LINK`, `COMMITMENT_LEVEL_SIGNED_NEEDS_LINK`, translated by the client.
- Not built: fractional caps.

## Funding shares (#529)

- A special terms request and a marketing activity (both are a discount grant request) carry two information fields,
  `fundingOwnPercent` and `fundingSupplierPercent` (0..100, at most two decimals, `numeric(5,2)`, nullable). Two stated
  shares make 100 (`FUNDING_INVALID`, the rebate rule `fundingIssues` reused). One share alone is allowed; none is null.
- They are stored on the request (and its draft) and copied to the registry row, shown on the card and in the approver's
  text. They change no price, no budget and no accrual; booking a supplier's share stays unbuilt (ADR-010).
- The pinned approvals contract has no funding field in `discountGrant.facts`, so the approver reads them in the first
  lines of `justification` (a bilingual note), not in `approverFacts`.
- The form shows them next to the below-the-floor attribute, as the rebate form does; absent shares stay null.

## Grant below the floor

- A grant may ask for a price below the floor for one product group or facet value and 1 to 200 named customers, one floor approval for the whole document
  (never company-wide). Zero price is refused.
- Scan limits: at most 200 lines under the floor and 5000 variants per request.
- One `price.below-floor` approval per customer, document id `<requestUuid>:<counterpartyId>`, document kind
  `discount-grant`. A newer version cancels the open one.
- The grant applies only when the grant approval and every floor approval are approved. The first refusal settles the
  request; a late result is stale. Counters are kept under the request lock.
- On materialization `grant_floor_line` stores `(variantId, approvedPrice)` and `DiscountGrant.allowsBelowFloor`
  is true when there is at least one line. The order floor check reads only those lines (minimum approved price,
  grant not ended).

## Marketing activities

- A marketing activity is a named period promotion filed as one discount grant request (kind `discount`, scope
  `all` or `customers`). Its number comes from the `marketing-activity` numbering type.
- The form starts from the partner as the special terms form does (also `?partner=<id>`); all customers is a separate
  explicit choice without a partner. The server applies the same visibility and partner check to named counterparties.
- For all customers the commitment policy is skipped (enforced in the service, never in the form). Named customers
  meet the special terms policy above.
- The activity links to its grant request and registry row; the card shows the approval state and period.

- Sales target (optional, #487): planned sales of the activity's goods for the whole period, in minor units of the
  channel currency, entered in the form and shown on the card. The results show the sales so far as a share of it; the
  sales come from the analytics service and mivend only divides two figures, no forecast of its own (owner, 2026-12-20).
- Results on the card (needs `ReadAnalytics`): shipped sales without VAT of the activity's product group and
  participants over its completed days against the same number of days before it, and an estimate of the discount cost
  (`sales x p / (100 - p)`, every sale assumed discounted). All customers count every customer, not only the price
  type's, and only for a viewer who sees them all. A product group the analytics filters cannot express counts all
  products (no cost estimate; unavailable for all customers). No trustworthy figure reads as unavailable.
- **Budget.** It counts the discount money the activity's rule gives an order (price before the discount minus the
  price paid, without VAT). It is booked when the order is confirmed (cart to payment), under a lock per activity,
  given back on cancellation and dropped when the order returns to the cart. It is never overdrawn: an order takes
  its whole amount or none of the activity. Once the budget is spent, carts no longer get the activity; placed orders
  keep it. The author is notified once. Previews consume nothing (ADR-010; owner 2026-12-20).
- A refused activity is replaced by the next benefit, which may be another budgeted activity; that one is checked too.
  If the order gets dearer, confirmation fails with `error.marketing-budget-price-changed`: the cart is already
  recalculated, the customer sees the new total and confirms again. Synced replicas and ERP orders are not booked.
- A short reservation reprices a placed order: its booking is measured anew under the same lock, a lost step is given
  back and an activity that takes over is booked within its budget or taken off the order.
- A staff edit of a confirmed order's lines measures its booking anew in the edit transaction (same lock and rules as a
  repricing): a lost activity is given back, one that now applies is booked within its budget or taken off the order
  (the order may then get dearer). Lock order of the edit: proforma lock, order lock, budget lock, as in a repricing.
- Discounts never add up: the largest one applies, and the card says so. There are no per-activity compatibility modes.
- Threshold ladders: marketing activities and, by owner decision 2026-12-28 (#540), special terms ("Ladder in special
  terms" below).

### Gift and bundle

The form offers percent, steps, gift and bundle. Both new mechanics name products (no product group) and are always a
lower price of lines the customer put in the order; mechanics and rules are described in
[ADR-010 mechanics](architecture/spm/adr-010-mechanics.md).

- Gift: when the order holds the trigger quantity of the trigger product, up to the given number of units of the gift
  product are free; the gift line's unit price falls by the free amount over its quantity, rounded up.
- Bundle: 2 to 10 products with minimum quantities and one percent; the percent applies to the lines of those products
  only while every one of them has its minimum. A fixed set price and free delivery are not built.
- Quantities count the order's line quantities. The number of free units is flat: buying twice the trigger quantity does not
  double the gift.
- A marketing template offers a gift with the `buy-x-get-y` mechanic and a bundle with the `bundle` mechanic; without them
  the form does not offer these kinds. Their figures live in the mechanic, so the percent and fixed price rules of a
  template do not apply to them. Special terms do not offer them. The budget, the cap, the floor and the decision trace treat the result
  as any discount; the trace shows the missing quantity when a trigger is not reached.

## Filter by partner

- The registry's `partner` filter matches the partners snapshotted when the request was filed; the marketing list's
  matches the partners the named counterparties belong to today. An activity for all customers names none.
- Picking partners (`in`) matches only through a named counterparty of them that the caller's counterparty scope
  covers. The partner card reads both lists with this filter.

### Several mechanics in one activity

`createMarketingActivity` takes the first mechanic in its own fields and up to four more in `extraMechanics`; each has
exactly one of percent, steps, gift, bundle and fixed price and its own product group or products. Period, parties,
price type, justification and budget are the activity's.

- Every mechanic is its own discount grant request, registry row and approval, so a mechanic works as soon as its own
  approval settles. `marketing_activity_mechanic` links the activity to all its registry rows (position 0 is the first).
- One budget covers the activity: the discount money of all its mechanics counts together, and an activity that does not
  fit is taken off the order with every mechanic, so no sibling mechanic takes over its lines.
- The activity's status, period results and "my terms" entry follow its first mechanic; the card lists the other mechanics
  with their own status (`mechanicEntries`). The applicability scope is the activity's and reaches every mechanic.
- Showing to customers and stopping need every mechanic settled (none pending); a stop ends every approved one.

### Mass rebate inside an activity

An activity may name one mass rebate program (`setMarketingActivityRebateProgram`, right `ManageMarketingActivity` plus
`ManageRebateProgram`; `null` unlinks). The program keeps its own scale, participants, approval, accrual and settlement
([rebate](rebate.md)), so one accrual has one source; the activity only groups it with its price mechanics.

- The program must not be ended, its period must lie within the activity's, and one program belongs to one activity
  (unique `rebateProgramUuid`). The card shows the program's number, status and period.
- The activity budget counts the price mechanics only; rebate accruals are not taken from it.
- A program cannot be linked to a stopped activity; stopping an activity does not end its program (the program is
  ended or suspended on its own page).

## Publishing to the client

- `publishSpecialTerms` (right `RequestDiscountGrantApproval`) sets `publishedToClient` on the registry row. It works
  only after the grant is materialized, is idempotent and is journaled. Withdrawing is always allowed.
- The shop reads `myCommercialTerms` and `priceExplanation` for the caller's own counterparty only. The schema carries
  no floor, purchase price, cost, reserve, margin, approval, justification, trace or scope words (guarded by a test).

## Early stop

- `stopSpecialTerms(id, reason)` (right `RequestDiscountGrantApproval`) and `stopMarketingActivity(id, reason)` (right
  `ManageMarketingActivity`, as create and publish) end an approved grant at once; the price type and every named
  counterparty must be visible to the caller, as for filing. A reason is required; a repeated call changes nothing; a discount loaded from outside the portal is refused.
- Under the grant request lock the `DiscountRule` and the `DiscountGrant` take the moment of the stop as their end, so
  price calculation, tier badges, below-floor coverage and active counts stop honouring the grant. The registry row
  keeps the approved period and records `stoppedAt`, who and why; its status is `stopped`. All are journaled.
- Staff see the status, date, author and reason; a customer who was shown the term sees `stopped` and the date only.
- Placed orders keep their prices; an open cart is repriced at its next recalculation.
- The grant is not sent to the ERP or other services, so nothing is notified. The approvals service keeps its approved
  request: its contract has no message for a stop.

## Freeze on commitment non-fulfilment (#546)

- `frozenAt` on the discount rules, grants and the registry row suspends a grant without touching its approved period. Price calculation, below-floor coverage and
  the client terms read skip frozen ones; staff still see the row. Set when a non-fulfilment approval is filed for the linked commitment, cleared when it is
  forgiven or cancelled, and replaced by the early stop end when it is rejected (`docs/external-approvals.md` "Commitment non-fulfilment approvals").

## Decided, not built yet

- Markup through special terms: the server and the approval contract accept a percent above 0 only (#499).
- The warning phase before a period ends (Work payload not published).
- No notification about an early stop; the approvals service keeps the request approved.

## Phone layout

Forms and cards use `minmax(0, 1fr)` tracks and a single column under 640px; a wide table scrolls inside its card.
Each UI change is checked at 390px in ru and en, light and dark.

## Templates

Special terms and marketing activity forms read the published mechanism templates of their kind
(`documentTemplateOptions`, right `RequestDiscountGrantApproval`).

- A template is mandatory as soon as one is published for the kind. With none published, filing works without one.
- Only templates the caller's roles allow and the form can express are offered; with none left, filing is refused.
- The server checks allowed benefit kinds, required, hidden and locked fields, defaults and ranges. A draft is not
  asked for what is missing. Numbers in a template are in major units.
- Fields the forms can carry: period, scope, commitment (special terms), discount percent, fixed price, budget
  (marketing), basis (the justification). A template that requires or fixes another one is not offered.
- The document stores the version it was made from (`discount_registry_entry.template`) and keeps its own values;
  a newer version changes nothing in it. A draft on a superseded version has to pick the current one.
- A filing through `requestDiscountGrant` is checked against special terms templates, also when it names no counterparty.
- A required `scope` field is met by a named partner or counterparty, an applicability scope given with the filing, or
  one already saved on the draft; it is asked for only when the document is sent. Every filing path applies the rules:
  the draft save and submit, `requestDiscountGrant` and the marketing activity creation.
- Compatibility and control level of a template are not applied to these documents.

## Applicability scope

Both forms can limit who gets the terms (`applicability_scope`, `docs/commercial-scope.md`): a counterparty scope by
partner, counterparty, group, territory, channel and the other counterparty slices, with exclusions. It needs
`ManageCommercialScope`; without it the block is not shown. Without `ReadCounterparty` (the marketer) a marketing
activity is for everyone its conditions select: no partner or counterparty can be named, partner names are withheld from
the registry, its search and its cards, and a condition for one client is filed by a manager as special terms from the
partner card.

- It only narrows: the grant still reaches nobody it did not name. A document without a scope prices as before.
- Applied to the customer's price, quantity steps, price benefits, below-floor coverage and `myCommercialTerms`.
  A customer outside it, or one whose answer is unknown, gets nothing; a guest is outside every scoped document.
- Membership of a dynamic scope is read at pricing time. Stored decisions of placed orders are not recalculated.
- Special terms: the scope is edited only in the initiator's draft, so a limited request is saved as a draft and then
  sent. A marketing activity takes it in `createMarketingActivity(input.applicability)`, in the same transaction.
  After that neither can change it.
- Manager-side lists of a counterparty's grants and their counts ignore the scope. A renewal starts with a copy of the previous scope
  (frozen list included), made by the server when its draft or request is created; without the right it stays as is.


## Paper form of the commitments (#541)

A special terms row with named customers has a printable form for the customer to sign: the terms, the period, the
benefit, the commitment goal and what happens if it is missed (the row's miss action), in Russian and English.

- It is a document template kind, `special-terms-commitment-form`, rendered by the shared document-template engine
  from an admin-uploaded, approved HTML body (`/commercial-terms/print-templates`), or from the neutral default body of the kind while no upload exists (`docs/printed-documents.md`, #547); an unapproved upload refuses the print.
- Each print gets a numeric number from its own sequence and is named `<terms number>-<form number>`. The PDF is kept in
  the private files bucket and served by `/special-terms-form/<uuid>` to a viewer who may see the terms; a stored form is
  never re-rendered. Printing needs the right to file special terms.
- A blank form (the same template with fill-in lines, bound to no terms) is printed from the same card.
- Signed paper (#541): a `customer-signed` draft carries the paper the customer signed. It is a contract file of kind `signed-commitment` on the contract of the linked commitment, attached to the draft (`subjectType` `special-terms`, `subjectUuid` the request uuid) through the common signed-document rule (`required_signed_document`, seeded at start). Only a draft takes it. Sending the draft runs the control `manager.signed-document-required` at the stage `file-signed-commitment` (default `block`); a direct filing without a draft is refused for this level because it has no uuid to attach to. The approvals request carries the `signed-commitment` link to the page of the special terms, where the paper is listed and downloaded.

## Ladder in special terms (#540)

Owner decision 2026-12-28, go confirmed 2026-12-29. Narrow only: the terms name a partner and counterparties (#544); a
ladder for everybody is a marketing activity.

- **One mechanism.** The ladder is the one of [adr-010-mechanics](architecture/spm/adr-010-mechanics.md) ("The ladder"):
  per-order thresholds by weight or amount, the highest reached step wins. Special terms reuse its calculation and its
  storage (one `DiscountRule` per step, the top step keeping the request's rule id and the only `DiscountGrant`, lower steps
  with `parentRuleId`). The rebate scale (a period, paid afterwards) is not reused and no third mechanism is added.
- **Request.** The special terms request carries `steps` (threshold kind, threshold, percent) next to the flat benefit; a
  request has either the flat benefit or the steps. Only the percent benefit types take steps; a fixed price does not.
- **Caps.** The percent cap of the commitment level and the maximum term are checked against the highest step, with the
  same refusals as for a flat percent (#537).
- **Approval facts and the floor.** The approval request carries the highest step as the percent (as the marketing ladder
  does); the floor decision and the rebate reserve read the highest step too, so a lower step never passes what the top
  one would not.
- **Portal.** The customer's terms and the order show the steps and the next step ("add N kg for P percent"), the same
  component as the marketing ladder; the catalog tier badges ignore grant scope and stay as they are.
- **Commitments.** Unchanged: a commitment counts the period (a month cut-off, #538), a step counts one order. Steps do not
  count towards the commitment and the commitment does not unlock steps.
- **Form.** The special terms form gets a "Steps" mode next to the flat percent, with the shared steps editor of the
  marketing form (ui-kit), both languages.

Built as designed. How it is stored and read:

- The filing and the draft take `ladder` (metric and steps) instead of `percent`; the server takes the top step as the
  percent (`withTopStepPercent`), so the caps, the floor plan, the approval facts and the registry row read the highest
  step. A flat percent together with steps, or steps for a fixed price, a final discount or a markup, is refused.
- The registry row keeps the steps (`discount_registry_entry.ladder`, null for a flat percent); the card, the customer's
  terms list and the form read them from there. A draft keeps unfinished steps in its own copy of the form.
- Document templates do not describe steps for special terms (their mechanics list has no ladder for this kind); a
  template is not extended for them in this change.
