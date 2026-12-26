# Commercial terms in the client portal (design, #487 and #484, ADR-010)

Status: agreed with 330 (2026-12-14), code follows. Owners: shop contracts are 330's (rebate client view exists: `rebateAgreementsForMe`, `rebateProgressForMe`,
`rebateSettlementsForMe`); this document adds special terms, marketing activities and the price explanation for the customer.

## What the customer sees

| Screen | Shows | Source |
|---|---|---|
| "My terms" (storefront, account) | the published special terms and marketing activities whose list of counterparties contains the signed-in customer's own counterparty (or a group of the counterparty tree) and that are active or coming, with period, discount, product group, what they need to do (a commitment is a condition, never shown as an internal control) | new shop queries below |
| Rebate progress | existing (`rebateProgressForMe`): current rate, step, goal percent, data date; never the turnover amount or the distance to the next step | 330's client view |
| "Why this price?" on a cart, checkout or order line | one plain sentence naming the source of the price: list price, a personal discount (special terms number), a marketing activity (title), a volume ladder; and the discount percent in force | new shop query below |

## Benefits in the cart and the order

- `cartBenefits` (no arguments, the caller's own active order): `applied` groups the winning discounts of the lines; `next` names, per line, the smallest quantity to add that the pricing confirms lowers its price (a granted discount is hinted at only once its special terms or marketing activity is published to the customer). `orderBenefits(orderId)` groups the stored decisions of a placed order of the caller's own counterparty.
- Candidate quantities come from the unmet thresholds the price evaluation itself records (volume ladders, promo triggers, discount setups of the caller's counterparty and price type); each is re-priced with that quantity and offered only when the price drops. Nothing is computed by the portal except rounding up to whole packs.
- List prices and markups are never listed as benefits. Not covered: offers that need another product to be added (gift promos) and combinations across lines.
- Threshold rules of a grant are visible (hints and catalog tier badges) only to the counterparties of that grant, and only once its special terms or marketing activity is published.
- A published ladder activity is listed in `myCommercialTerms` with its steps (`ladder`); `percent` is the top step.

## Manager read of order benefits

Admin API `orderBenefits(orderId)` (`ReadOrder`, order scope as `order`; an order outside the scope answers like a missing one) returns `{ applied, next }` with the Shop API field shapes. It reuses `CartBenefitsService`: a draft order (`Draft`, `AddingItems`) is priced now, `next` included; any other order lists its stored decisions and `next` is empty. The counterparty is the order's own, so the staff answer equals the customer's for the same order (published special terms only). `next` carries the quantity to add and the resulting percent per line, no amount or threshold figures.

Admin API `orderLineLadderTrace(orderId)` (`ReadOrder`, the same order scope; nothing is written) is the staff diagnostic for "why no discount on this cart": for a draft order it runs the live pricing pass and returns, per line, the resolved price type, the variant's facets (`facetCode:valueCode`, the brand as `manufacturer:<id>`), the piece weight, the secured quantity and every rule weighed with its reason and `have`/`need`. A rule missing from `candidates` was dropped before the weight check (price type, validity, facet). Any other order answers an empty list.

## Never reaches the customer

Purchase price, the floor price and whether a line is under it, the rebate reserve, margins, approval state and approvers, the list of other counterparties of a grant,
the justification and the exception reason, `allowsBelowFloor`, trace rows of rules that did not win (a lost candidate may be somebody else's term), the decision trace itself.
A schema guard test (in the style of the price-type guard) fails when any field name of the response types of these queries contains, case-insensitively, one of the substrings `floor`, `purchase`, `cost`, `reserve`, `margin`, `approv`, `justification`, `exception`, `candidate`, `trace`, `scope` or `counterpart` (so a new `counterpartyIds`, `approvalId` or `costPrice` fails the guard too); the one allowed place for a counterparty is the caller's own, which is not a field of these types.

## Shop API (to be agreed with 330)

All read-only, scoped to the signed-in customer's OWN counterparty (the visibility rules of orders and prices already in the shop, a group means the group and its subgroups); a term issued to another counterparty of the same partner is never shown: special terms are a price given to a named list, so a neighbour's term is a foreign price. Partner-wide visibility would be a separate decision of the owner, quoted here if it is ever taken (none so far; the owner's decision about rebate steps in docs/rebate.md "Client view" covers rebates only). A customer with no counterparty gets empty lists, never an error naming another customer.

- `myCommercialTerms(options: {take, skip, kind: special-terms|marketing|all}) : { items: [CustomerTerm!]!, totalItems }`.
  `CustomerTerm { uuid, kind, number, title, status: active|upcoming|ended, percent, productGroupName, validFrom, validTo, summary }`.
  Only entries with `publishedToClient` true and a settled approval (`materialized`): a pending or rejected request is invisible. Titles are the person-written `title`; a missing title is shown as "Terms <number>".
  `publishedToClient` is set by a manager (a button on the registry card, like `publishRebateAgreement`).
- `priceExplanation(orderLineId: ID!) : PriceExplanation` and `priceExplanationForVariant(variantId: ID!)`:
  for an order line the answer is derived from the stored decision trace (#481), which exists per order; for a variant outside any order there is no trace, so the answer is a live calculation of the winner by the same pricing code for the caller's counterparty, with no trace and no losers, and it returns only the winner too.
  
  `PriceExplanation { sourceKind: list|personal|marketing|volume|promo, sourceNumber, sourceTitle, percent, referencePrice, price }` for the line's price type; a server projection that keeps only the winner and drops costs and losers.
  Prices are in the customer's own units; `referencePrice` is the list price the customer already sees.

- `priceExplanation` checks that the line belongs to an order the caller may see by the existing order visibility rules of the shop (the caller's own counterparty, no partner rule for orders); a foreign line gives an empty answer, never an error.
- A personal discount shows its `sourceNumber` and `sourceTitle` only when it has `publishedToClient`; otherwise only `sourceKind: personal`.
- Module ownership: both queries live in price-entry (they read its registries). Rebates keep their own module in the rebate plugin; the storefront links "My terms" and "Bonuses" in the navigation but never merges their data, and `rebate` is not a kind of `CustomerTerm`. The partner-level visibility rule of rebates is in docs/rebate.md "Client view" and is not repeated here.

## Access and privacy rules

1. Scope: the caller's own counterparty; a group of counterparties means the group and all its subgroups (skill counterparty-groups); never the partner's other counterparties.
2. A bounded read: lists take at most 50, no per-row queries (join in SQL, or one batched read).
3. Wording is generic and translated by the portal from codes (`sourceKind`), the server sends no sentences.
4. A term shows while its list names the caller's counterparty; moving a counterparty to another partner changes nothing here.

## Tests

Unit: the projection drops every forbidden key; sentence selection by `sourceKind`. Integration on real Postgres: scope isolation (another customer's and another partner's terms never appear), unpublished and pending rows invisible, bounded take, deleted/ended rules. Access test row for the new queries (customer role only). Storefront e2e: one route (a customer with a published term sees it; the line explanation shows the source), screenshots ru/en light/dark/390px.

## Decisions (330, 2026-12-14)

1. Both queries in price-entry; rebates are not in the list.
2. `publishedToClient` of special terms: a column on the registry row and `publishSpecialTerms(id, published)` with the same right as filing; publishing only after the approval has settled (`materialized`), unpublishing always; idempotent and written to the change journal. The same for `marketing_activity`.
