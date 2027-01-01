# Pricing architecture

How a price is determined, from ERP import to catalog display to the price actually
charged on an order.

---

## Entities involved

| Entity                     | Plugin                    | Purpose                                                          |
| -------------------------- | ------------------------- | ---------------------------------------------------------------- |
| `PriceType`                | `plugin-customer-pricing` | Named price tier (e.g. `WHOLESALE`, `RETAIL`)                    |
| `CustomerPriceType`        | `plugin-customer-pricing` | Customer → `PriceType` assignment (one active row per customer)  |
| `ProductVariantPriceEntry` | `plugin-price-entry`      | `productExternalId × priceTypeCode → price` — the base price     |
| `DiscountRule`             | `plugin-price-entry`      | Facet + time-window percentage discount on top of the base price |
| `DiscountSetup`            | `plugin-price-entry`      | One ERP discount/markup setup document: recipients, product list |
| `Counterparty`             | `plugin-counterparty`     | Legal entity; carries the `priceType` string from the ERP        |

**Fallback price (issue #70):** a guest, or a customer whose own price can't be resolved, gets the
branch's default `PriceType` (`BranchSettings.defaultPriceTypeId`, see #66) with only
general/all-counterparty discounts applied — never a customer-specific one and never a raw index
price. This replaces the earlier "no price resolved at all" stance; what the storefront _displays_
to a guest is decided separately below.

**Guest display (decided 2026-10-04):** the API still resolves the branch-default price and stock
tier for a guest (`customerPrice`, `stockLevel`), but the storefront UI does NOT show them to a
guest: product cards say "Log in to see prices" and hide the stock tier. The default price is the
branch's retail `PriceType`, so exposing it through the API is accepted, not a leak to close.
Showing guest prices in the UI later is a pure frontend change (the `isLoggedIn` conditions in
`ProductListView.vue`/`ProductScrollRow.vue`/`MvProductCard`).

The default branch and its `BranchSettings` are bootstrapped by `plugin-access-control` (issue
#161): `BOOTSTRAP_BRANCH_NAMES` lists branches to create (the first becomes
`GlobalSettings.defaultBranchId` if empty) and `DEFAULT_PRICE_TYPE_CODE` picks the default price
type by code. Idempotent, never overrides admin-set values. If the price type has not synced yet
there is no default until the next restart (the lookup is retried on every bootstrap).
Once `defaultBranchId` is set, bootstrap creates and renames no branch: the administrator owns them
from then on, so renaming a branch or changing `BOOTSTRAP_BRANCH_NAMES` afterwards adds nothing (#286).
The ERP branch sync creates a branch but never overwrites the name of an existing one, so a rename sticks.

Default branch (#286): the fallback for guests and customers whose counterparty has no branch (price
type, warehouse and stock come from its `BranchSettings`), for staff without branch settings, and for
the branch of an order placed for a counterparty without one. It is not part of the read-time
order/proforma visibility chain (see `docs/access-control.md`). SuperAdmin renames branches
(`renameBranch`, the `erpId` never changes) and moves the default (`setDefaultBranch`) on the dashboard
Branches page; it can be moved but never cleared, and `defaultBranchId` is not writable through
`updateGlobalSettings`.
Branch is mivend's own entity (see docs/access-control.md), never sent by the ERP over Kafka, so
bootstrap-by-name is the source of truth for branches on Kafka-only contours.
The default channel currency is set from `DEFAULT_CURRENCY_CODE` (default `RUB`) by the same plugin; Vendure creates it as USD and `ChannelService.update` re-currencies its variant prices.

---

## Price type visibility and the derived floor (#235)

`PriceType.visibility` (`customer` | `confidential`, default `confidential`) decides who may see a
type; the rules live in `docs/access-control.md` (layer 4, `PriceTypeAccessService`).

**Classifying the customer set is a data step, not code.** After the migration every type is
confidential. Apply `infrastructure/scripts/price-type-visibility.sql` to the contour's database
with the codes of the customer types, for example
`psql -v customer_codes=code-a,code-b -f price-type-visibility.sql`: it marks those types
`customer` (never the purchase type) and fills every still-empty branch allow-list with all
customer types. Types nobody classified stay confidential. The local seed applies it to its
synthetic types.

**The floor is derived, not a price type.** The ERP price-type stream carries `isPurchasePriceType`
(exactly one type) and `ceilingPriceMultiplier` (only on that type); they are stored as
`PriceType.isPurchase` / `ceilingMultiplier` (a partial unique index keeps one purchase type, a new
one takes the flag over). `FloorPriceService.forVariants` = the variant's purchase entry x the
multiplier; without a purchase type, multiplier or entry the floor is unknown and the existing
rule applies (no floor = approval). The floor check and the `floorPrice`/`floorPricesForVariants`
queries use it; the latter need `ReadConfidentialPriceTypes`. A purchase type is never resolved as
a customer's selling price. Re-checking open orders when the floor changes: #256.
A grant approved to go below the floor (`DiscountGrant.allowsBelowFloor`, docs/external-approvals.md "Below the floor price") covers its counterparties' lines only at the positions and prices the approvers saw (`grant_floor_line`, written when the grant is applied), until its `validTo`: the order floor check treats such a line as in order when its price is not below the approved one. A position added to the group later, or a lower price after the reference price fell, is not covered and needs its own approval. The preview shown to the approver uses the price of this one grant (best percent); when another discount wins in an order the line is judged by the ordinary floor check as before.

## How a customer gets a price type

**Rule (decided 2026-12-27, #530):** the selling price type lives on the **partner** (the commercial
unit) and is held in mivend only; it is never sent to the ERP. Contracts do not take part in
pricing, and a contract price type is not a price exception (a customer who needs other
conditions gets special terms). Resolution is one SQL (`partnerPriceTypeIdSql` in
plugin-customer-pricing, used by `CustomerPricingService.getCustomerPriceType` and
`PriceEntryService`), read at request time:

```
customer → counterparty → open partner_counterparty link → partner.priceTypeId (active selling type)
no partner type  → CustomerPriceType row (the ERP counterparty type, written from the counterparty stream)
no row           → branch default / wholesale fallback
```

- Staff set it with `setPartnerPriceType(partnerId, priceTypeId, reason)` (partner edit right and scope,
  an allowed active selling type; `null` clears it). Each change writes a `price-type-change` entry to the
  partner history.
- A counterparty without a partner, or whose partner has no type and no ERP type, is priced by the
  fallback and listed in the price type gap report (`no-partner`, `price-type-not-set`).
- The migration backfilled the partner type once where all of a partner's customers agreed on the type
  pricing resolved at that time (active main contract, else the customer type); disagreeing partners were
  left empty.
- `contract.priceTypeId` is still stored and sent to the ERP, but it is not a user decision: on create the server
  fills the default (partner type, else the counterparty type, else wholesale) and refuses any other value
  (`CONTRACT_PRICE_TYPE_NOT_EDITABLE`); on update it must equal the stored value. Pricing never reads it.

**Legacy flow (description below is what the old code did, kept for context; the ERP counterparty
stream does not carry `priceType`, so it never fires against real data):**

```
ERP counterparty record (priceType: "WHOLESALE")
    → ERP partner stream: customer-counterparty assignment
    → CounterpartyService.setCustomerCounterparty()
        → CounterpartyService.assignPriceType()
        → CustomerPricingService.assignCustomerPriceTypeByCode(ctx, customerId, "WHOLESALE")
            → upsertPriceType(code, code)      // creates PriceType row if missing
            → setCustomerPriceType(customerId, priceType.id)  // upserts CustomerPriceType
```

`CustomerPricingService` is exported from `@mivend/plugin-customer-pricing` and injected
directly into `CounterpartyService` (`packages/plugins/counterparty/src/counterparty.service.ts`) —
standard NestJS plugin-to-plugin dependency, not an event.

**History:** this used to write to a Vendure `CustomerGroup` named after the price type
(`CustomerGroupService`). Nothing else in the codebase ever read that group — it was
dead-end plumbing, and the real lookup below always resolved to `null` for every
ERP-imported customer. Fixed in July 2026; if you see references to `CustomerGroup` and
pricing in old code or docs, they're stale.

---

## How a price is resolved (catalog display AND real orders)

Single entrypoint, used everywhere a price is needed:

```
PriceResolutionService.resolve(ctx, variantId)
  packages/plugins/price-entry/src/price-resolution.service.ts

1. priceTypeCode = PriceEntryService.getPriceTypeCodeForUser(ctx)
   — raw SQL join: customer_price_type → price_type, keyed by ctx.activeUserId
   — null if the customer has no assigned price type (or is a guest)
   → if null (or step 2 finds no PriceEntry row): fall through to the
     branch-default fallback (step 1b) instead of returning both null

1b. FALLBACK (#70, when step 1/2 can't resolve the customer's own price):
    branchId = counterparty's own branchId, else GlobalSettings.defaultBranchId
    — in practice this always takes the GlobalSettings.defaultBranchId branch today:
      Counterparty.branchId is never populated (no auto-assignment rule exists yet,
      see docs/access-control.md's "Branch scope" section and issue #65)
    defaultPriceTypeId = BranchSettingsService.resolveEffective(branchId).defaultPriceTypeId
    basePrice = PriceEntryService.getForVariant(ctx, variantId, defaultPriceTypeId)
    percent = DiscountRuleService.getBestPercent(ctx, defaultPriceTypeId, facetValues, now,
              weightByFacet, counterpartyId: null)   — counterpartyId explicitly null,
              so only general/all-counterparty DiscountRules can match here, never one
              scoped to a specific customer
    → only if this ALSO fails to resolve (e.g. empty bootstrap, no BranchSettings yet)
      does resolve() return { customerPrice: null, compareAtPrice: null }

2. basePrice = PriceEntryService.getForVariant(ctx, variantId, priceTypeCode)
   — reads ProductVariantPriceEntry, joining variant -> product -> `customFieldsExternalid`
   → if no PriceEntry row exists for this product+priceType: fall through to 1b

3. facetValues = merge(ProductVariant.facetValues, Product.facetValues)
   — facets such as category are assigned to the PRODUCT, not the variant (brand is
     not a facet, but matches as a synthetic `manufacturer` entry, see "Brand / manufacturer"
     below), so both levels must be checked or matching silently misses
     everything (this was a real bug during development — verify with both
     relations loaded if debugging "discount doesn't apply")

4. percent = DiscountRuleService.getBestPercent(ctx, priceTypeCode, facetValues, now, weightByFacet)
   — SQL-level filter: priceTypeCode matches, validFrom <= now <= validTo
   — in-memory filter: facetCode/facetValueCode matches one of the variant's facet
     values, OR the rule is global (facetCode/facetValueCode both null)
   — a rule with minWeightKg set also requires weightByFacet to meet the threshold
     (see "Volume/weight-tiered discounts" below) — weightByFacet is empty here for
     catalog display, so tiered rules simply never match at this call site
   — returns the MAXIMUM percent among all matching rules (no stacking)

5. if percent is null:  { customerPrice: basePrice, compareAtPrice: null }
   else:                { customerPrice: round(basePrice * (1 - percent/100)),
                          compareAtPrice: basePrice }
```

`compareAtPrice` is only ever non-null when a discount is actually active — the
storefront must never show a strikethrough price otherwise (see ui-kit rule below).

### Where `resolve()` is called from

| Call site                                          | Query path                                                     | File                                                                   |
| -------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `ProductVariant.customerPrice` / `.compareAtPrice` | raw `products`/`product` GraphQL queries (product detail page) | `packages/plugins/price-entry/src/price-entry.resolver.ts`             |
| `SearchResult.customerPrice` / `.compareAtPrice`   | Elasticsearch-backed `search` query (catalog grid/list)        | `packages/plugins/search/src/search.resolver.ts` + `search.service.ts` |
| `OrderLine.unitPrice` (the actual charged price)   | `addItemToOrder` / `adjustOrderLine` / address changes         | `apps/server/src/customer-price-calculation.strategy.ts`               |

**Never duplicate the discount-matching logic in a fourth place.** If a new surface
needs a price, call `PriceResolutionService.resolve()`. This is what keeps catalog
display, product page, and the real order total from diverging.

`SearchResult` price fields go through `CatalogPricingService` (`catalog-pricing.service.ts`): one
request-scoped batch per `RequestContext` (a DataLoader plus a `LookupMemo`) preloads facets, prices
and counterparty setup members for all cards of the response, then runs the same `resolve()` and
`resolveTiers()` per variant against the memo. `customerPrice`, `compareAtPrice` and `discountTiers`
share one resolution per variant, and nothing is cached across requests. The query count is constant
in the number of cards (24 or 100 cards: 7 queries for a customer on a setup, was about 20 per card).
A transient failure of a shared lookup inside one request (the memo keeps the rejected promise) fails every card of that request, where the per-card path failed only its own card.

---

## Real order pricing

Vendure's default `OrderItemPriceCalculationStrategy` just uses
`ProductVariant.listPrice` — a single, price-type-agnostic value. Without a custom
strategy, `customerPrice`/`compareAtPrice` would be **catalog-display only**: the
customer would see a wholesale/discounted price in the storefront, but the order itself
— and whatever total reaches ERP — would be priced from the raw ERP import price. This
was a real (now fixed) gap; the fix must be understood before touching pricing again.

`CustomerPriceCalculationStrategy` (`apps/server/src/customer-price-calculation.strategy.ts`)
is registered as `orderOptions.orderItemPriceCalculationStrategy` in
`apps/server/src/vendure-config.ts`. It's invoked by Vendure on `addItemToOrder`,
`adjustOrderLine`, and address changes (see Vendure's `OrderItemPriceCalculationStrategy`
docs for the exact list). It calls `PriceResolutionService.resolve()` and uses
`customerPrice` as the line's unit price, falling back to `productVariant.listPrice`
only when neither the customer's own price nor the branch-default fallback resolves.

Uses Vendure's `init(injector)` pattern (a plain class instantiated with `new` in
`vendure-config.ts`, not a NestJS-managed provider) to pull `PriceResolutionService`
from the `Injector`. `apps/server/src/order-code.strategy.ts`
(`DateStampedOrderCodeStrategy`) is a sibling strategy in the same file/pattern family,
though it no longer needs `init()` itself — its `code = ORD-YYYYMM-<random hex>` format
needs no DB access at all (see "Do not redo" below for why the previous MAX+1 approach
was replaced).

---

## Price entries are keyed by the product ERP id (#297)

An entry is stored per product ERP id (`product.customFieldsExternalid`) and price type code, never per variant. A
price event is stored the moment it arrives, even before its product; the variant resolves it at read time through
variant -> product -> ERP id. Consequences:

- All variants of one product share one price. The admin mutation `upsertPriceEntry(variantId, ...)` and
  `bulkUpsertPriceEntries` therefore price the whole product; a variant whose product has no ERP id is rejected
  (`upsertPriceEntry`) or skipped (`bulk`). No UI writes entries; the manager catalog only reads them
  (`priceEntriesForVariants`), and the ERP models one variant per product, so no screen expects per-variant prices.
- A price stored for a product that never arrives stays as an orphan row. This is intended (it costs nothing and
  resolves if the product shows up later); `reconciliation-local-counts` counts the table as a whole, so orphans
  are included in the local count.
- `getForVariants` pins per-variant index lookups for up to 500 ids (`LATERAL ... OFFSET 0`) and uses a plain join
  above that; see "Pricing benchmark" in `testing-strategy.md` for the plans and numbers.

## Loading prices and rules

Discount rules are created through the product API (`bulkUpsertDiscountRules`), not by an ERP
stream; `minAmount` there is in the smallest currency unit. Prices arrive in the `price` stream and
reach `PriceEntryService.upsertByProduct`. A `price` message carries `productExternalId` (the product's
ERP id), not a SKU, and does not need the product to exist yet.

`DiscountRule.erpId` is the natural upsert key (not the facet/period combination) —
rules can be edited or reissued from the ERP with the same identity.

---

## Business rules (do not deviate)

- Discounts are (almost always) scoped to a facet — category, manufacturer (facet code
  `manufacturer`, value code = ERP manufacturer id), or any other facet code. A **global** discount (both `facetCode`/`facetValueCode` null) exists but
  is rare; it applies to every variant for that price type.
- If a variant matches multiple active rules, the **highest percent wins**. No stacking within a step; between
  waterfall steps only under a published `stacking` policy (below).
- The `discountRules` listing is paginated (`findByPriceType`, take default 50, max 200, skip); price resolution is not paginated: it reads every active row (price type rules, discount setups, retro-bonus membership per rule) in keyset batches under the shared emergency ceiling of `readAllByKeyset` (10000 rows). Exceeding it fails the request with `QUERY_TOO_LARGE` and never truncates; a warning is logged at 80 percent of the ceiling. The real fix is selecting only the rules that match the cart's facets in SQL (tracked separately).
- Discount periods (`validFrom`/`validTo`) are **always fully bounded** — the business
  never runs open-ended discounts, and ERP currently caps periods at ~3 months. Periods
  for the same facet/price-type combination don't overlap in practice.
- "Now" for period matching is server time at the moment of resolution — a catalog
  browse and an order placement can reasonably see different results if a period
  boundary passes between them; this is expected, not a bug.
- `compareAtPrice` is `null` whenever no discount is active — **never** show a
  strikethrough price otherwise. `MvProductCard`/`MvProductRow` (ui-kit) used to always
  strike through the raw retail `price` whenever `customerPrice` was present, regardless
  of any real discount — that was a bug (fixed alongside `DiscountRule`), not a design
  choice; don't reintroduce it.
- `compareAtPrice` must **never** be `variant.price` (Vendure's built-in field) — it
  always comes from `PriceEntry`, only when `DiscountRule` actually reduced it.

---

## Commercial policies (ADR-010: compatibility and limits)

`plugin-commercial-policies` keeps versioned policies (`commercial_policy`, `commercial_policy_version`; draft, published,
retired; one draft and one published version per policy; a published version is never edited). Publishing replaces the
published version at once. Scope: all customers, partners or counterparty groups with subgroups, and the whole
assortment or property values. Managed under Settings, Commercial terms (`ManageCommercialSettings`).

`CommercialPolicyReadService` is the read port: `activeFor` returns every published policy covering a subject,
`priceRules` what `PriceResolutionService.resolve()` applies:

- **Applied:** compatibility `largest-benefit` (the default without any policy), `priority` (the first step in the order
  with a discount wins), `cap` and `stacking`; limit `rate-cap`. One compatibility policy governs (highest precedence, then latest
  publication); of all applicable caps the lowest holds. The decision trace names the policy (`won-capped`,
  `lower-priority`).
- **Stacking** (off unless published): each step's largest positive percent applies to the already reduced price in the
  rule's step order, `total = 1 - prod(1 - p)` (10% then 5% = 14.5%), one rounding of the final price. The optional
  `capPercent` and every rate cap bound the total; the lowest wins. Markups never stack; a final discount or fixed price
  replaces the stacked price only when strictly lower. The trace shows the price after each step; the line's source is
  the largest stacked candidate. Rebate overlap is not affected.
- **Recorded only:** `exclusive`, `best-deal`, `group-exclusive`; benefit caps, total budget, number of
  applications, minimum margin and the behaviour on exhaustion. The portal marks them "not used in prices".
- **Outside the path:** manual line price changes, the tier scale on product pages and the pre-approval estimates of
  special terms and marketing activities are not capped or reordered.

Approval thresholds are not here: they stay in the approval service.

---

## Volume/weight-tiered discounts

The business also has discounts scaled by the **purchase weight** of a facet-scoped
product group in a single order — e.g. 15% at 500kg, 18% at 800kg, 20% at 1000kg of a
given brand. This is fundamentally different from the facet+period discount above: it
depends on the quantity/weight the customer is actually buying, which isn't known while
browsing the catalog — it can only be computed at order time, across all matching order
lines.

**Built** (weight-based ladder):

- A marketing activity writes a ladder (weight or amount) as one rule per step, see
  [adr-010-mechanics.md](architecture/spm/adr-010-mechanics.md) "The ladder"; it uses this same calculation.

- `DiscountRule` has a nullable `minWeightKg` column
  (`packages/plugins/price-entry/src/discount-rule.entity.ts`). Flat facet+period rules
  keep it `null`; a ladder rung sets it. Both share the same table and matching method.
- The weight of a line is `unitWeightKg / unitRatioToBase` per piece (`piece-weight.ts`; the ERP weight is that of the
  sales unit, a line counts pieces); the legacy `weight` field is empty in production and nothing reads it. Unknown
  weight or ratio counts as 0, never a guess.
- `DiscountRuleService.getBestPercent(ctx, priceTypeCode, facetValues, now, weightByFacet)`
  — `weightByFacet: Map<'facetCode:valueCode', kg>` is empty for catalog display (no
  order/quantity context, so tiered rules never match there) and populated by
  `PriceResolutionService` when an `orderContext` (`{ order, quantity }`) is passed. A
  rule qualifies if its facet matches AND (`minWeightKg` is null, OR the aggregated
  weight for that facet meets it) — flat and tiered rules are evaluated together, same
  "highest percent wins" reduction, no special-casing.
- `PriceResolutionService.resolve(ctx, variantId, orderContext?)` computes
  `weightByFacet` by summing `quantity × piece weight` (unit weight in kilograms over the unit ratio) across the variant being priced
  plus every other line already in the order that shares a facet value (skipping the
  line being priced itself if it already exists, to avoid double-counting on
  `adjustOrderLine`).
- `OrderDiscountService` passes `{ order, quantity }` as `orderContext` (see "Order-dependent discounts"); it is the _only_ call site that does; catalog/product-page/search
  resolvers still call `resolve()` with no order context, so tiers are correctly invisible
  while browsing.

**How rules get created — ERP is a data-loading channel, not the only one.** The
bulk rule mutation `bulkUpsertDiscountRules`
exists mainly to make **dev/test seeding** convenient (`infrastructure/scripts/seed-erp.mjs`,
`packages/e2e/fixtures/seed.ts`) — in production, discount rules (flat and weight-tiered
alike) are **not expected to come from the ERP**. The plan is a manager-facing portal
built on Vendure's Admin API, with a multi-step approval workflow (director, department
heads). That portal will call the exact same Admin GraphQL mutations already exposed —
`upsertDiscountRule` / `bulkUpsertDiscountRules` — directly against
`DiscountRuleService`. **No data-layer rework needed** when that portal is built; ERP
import and a future admin portal are two independent writers into the same table.

**Built — sum-based ladder.** Tiers can also be keyed on purchased **amount** (money
spent on a facet-scoped group), not just weight — e.g. "spend 2,000₽ on a facet, get
30% off". `DiscountRule.minAmount` (smallest currency unit, alongside `minWeightKg`) is
the parallel metric; a rule sets **one or the other, never both**. In
`PriceResolutionService.buildAggregates()`, `amountByFacet` sums `quantity × basePrice`
per facet across the priced line and every other matching order line, computed in the
same pass as `weightByFacet` (one query per order line, not two).
`DiscountRuleService.getBestPercent()` takes both maps and picks the highest percent
among all eligible rules — flat, weight-tiered, and amount-tiered together, still one
reduction, no special-casing between the two metrics. `DiscountRuleInput.minAmount`
is in the smallest currency unit (the seed gateway converts a decimal amount). Verified end-to-end via
`packages/e2e/storefront/orders/amount-discount.spec.ts`.

**Built — UX.** No live "buy N more kg for a better price" calculator, as agreed — just:

- A popup on add-to-cart, reusing catalog-level `compareAtPrice`/`customerPrice`
  already fetched by `ProductListView.vue`/`ProductPage.vue` (no backend change — this
  only ever reflects the _flat_ facet+period discount, never a tier, since the catalog
  has no order-quantity context). Wired through
  `useCartActions.onAddToCart(variantId, qty, discountHint?)`
  (`packages/storefront/src/composables/useCartActions.ts`).
- A static promo block in the cart (`CartPromoBanner.vue`,
  `packages/storefront/src/pages/cart/`), which _does_ reflect the real active discount
  including a reached tier — via a new `OrderLine.compareAtPrice` field
  (`OrderLineDiscountResolver` in `price-entry.resolver.ts`): the price before every discount, from the
  same `PriceResolutionService.resolve(ctx, variantId, { order, quantity })` call the promotion uses —
  zero new pricing logic, just a read-only view of it.
- The popup itself (`MvNotificationPopup`/`MvNotificationPopups`, emitted with `notify()`, #348) lives in
  `ui-kit` as a general-purpose primitive (queue-based, module-level state, no Pinia dependency) —
  not discount-specific. This hint is ephemeral (shown, not kept in the bell). Mounted once in `App.vue`.
- **Known gap, not fixed here:** `ProductScrollRow.vue`/home-page widgets
  (`useWidgetProducts.ts`) still don't fetch `compareAtPrice` at all (pre-existing,
  noted when `ProductPage.vue` was wired) — the popup won't fire from home-page
  "Add to cart" clicks. Low priority; fix by mirroring the same field addition already
  done for `useProductList.ts`.

Vendure has a native Promotions engine (`has-facet-values-condition` +
`facet-values-percentage-discount-action` in `@vendure/core`) that's close to this shape
but operates on `OrderLine.quantity` (piece count), not weight/amount — not reused here,
since the custom-strategy approach above already covers both metrics without it, but
worth knowing it exists.

## Currency

The default Channel's currency is set by config (`DEFAULT_CURRENCY_CODE`, default `RUB`) and
reapplied at every boot by `DefaultChannelCurrencyBootstrapService` (single available currency; an exception to create-only bootstrap, see `docs/access-control.md`).
Config is the source of truth: a currency changed in the admin UI is reverted on restart.

## Brand / manufacturer

The brand shown on cards, the cart, checkout, the product page and in discount messages is the
product's `manufacturer` relation (`Product.customFields.manufacturer`), never a facet. The Shop
API exposes it as `Product.manufacturer { id name }` and `SearchResult.manufacturer`
(erp-integration, batched per request); the storefront reads it only through `brandOf`
(`packages/storefront/src/utils/brand.ts`). There is no `brand` facet — nothing assigns one.

A `DiscountRule` with `facetCode = manufacturer` and `facetValueCode = <manufacturer ERP id>`
matches by that relation: `toFacetsAndWeight` (`order-preload.ts`) adds one synthetic entry
`{ facetCode: 'manufacturer', valueCode: <Manufacturer.externalId>, name }` to the product's facet
values when it has a manufacturer. Everything that matches rules reads that one list — tier display
(`resolveTiers`), price resolution, tier progress and the per-facet order aggregates — so a brand
ladder (percent by amount or weight) counts every cart line of that brand and never mixes brands.
The relation loads with the same single variant query as the facets (a join; no extra query per
variant on a catalog page or in a cart preload). No facet value, column or brand list is involved.

---

## Products without a price

The ERP publishes prices per product and price type; a large part of the catalog (mostly items
not in stock) has no price row at all (staging, 2026-10-06: ~38% of variants), which is real
upstream data, not a sync loss. A logged-in customer sees "Price on request" with a "Request
price" action instead of a dash; guests see "Log in to see prices".

## Special terms that set a price (#487)

Special terms give one of four benefits (`benefitType` on the request, registry row and `DiscountRule`):

| Benefit               | Price of a unit                                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `additional-discount` | `round(customer base price x (1 - percent/100))`, only for the rule's price type; the highest percent of all sources wins |
| `final-discount`      | `round(list price of the rule's price type x (1 - percent/100))`, whatever the customer's own price type                  |
| `fixed-price`         | `fixedPrice` (minor units per unit, channel currency), for 1 to 100 chosen products or one product group value            |
| `markup`              | the negative-percent form of an additional discount (`percent` -100 to -1): `round(base price x (1 - percent/100))`       |

A markup (#499) is given to named counterparties only (never company-wide, and a rule without a customer grant applies to
nobody), has no thresholds and no below-floor request, and competes by max like every percent, so it applies only when
nothing better matches. It cannot be published to the customer, is left out of their terms, and "why this price" shows the
raised price as their list price. Templates offer it through the `markup` mechanic (special terms only). Routing (head of
sales) is the approvals service's.

A final discount and a fixed price replace the price only when it is strictly below what every percent source gives
(`price-benefit-resolution.ts`), so they never raise a price and never stack. They have no thresholds, apply in the
catalog, cart and order alike, and need a customer base price: a variant without one stays "price on request".
`compareAtPrice` is the customer's base price when the result is below it. In the decision trace and "why this price"
such a rule is kind `grant`, its `percent` being what it takes off the customer's base price. The floor check is the
ordinary one; a below-floor request scans the chosen products or the group at the resulting price. The price list of a price
benefit is never the purchase type, and a final discount takes only a `customer`-visible type.
Under an active commercial policy rate ceiling the customer pays the ceiling price, not the agreed fixed price or final discount.

`discount.grant` carries `benefitKind`, `percent`, `fixedPrice` (fixed price only) and `unmetConsequence`. A fixed price
also sends the largest discount from the named price list over the covered products (rounded up, negative when above the
list; refused on submit when it is exactly 0 or below -100), and for a final discount or a fixed price the justification starts with
the benefit in words, naming the price list. A fixed price above the customer's own price never applies. Economics on the
form are shown for an additional discount (cost) and a markup (amount added).

## Order-dependent discounts (one pass, #196)

Tier ladders (weight/amount), promo rules and discount setup documents depend on the whole order, so they are a
Vendure promotion, not part of the line's list price:

- `CustomerPriceCalculationStrategy` prices a line with the flat facet+period discount only
  (`resolve(..., { orderRules: false })`); `OrderLine.unitPrice` is that price.
- One automatic `Promotion` (provisioned at boot by `OrderDiscountPromotionBootstrapService`, re-enabled if a
  staff member disables it) carries the condition `mivend-order-discount-condition` and the item action
  `mivend-order-discount`. Vendure runs it for every line inside every order mutation's own transaction, so
  there is no background pass, no marker and no `activeOrder` wait; totals are always consistent.
- `OrderDiscountService.stateFor` evaluates the order once per snapshot (cached per `Order` object and line
  signature) with the full `PriceResolutionService.resolve`; the per-unit discount is `listPrice - bestPrice`.
  ONE action means the highest percent among all sources wins (never stacked, as before); never add a second
  promotion for these rules, Vendure would stack it.
- Skipped: lines with a manual unit price (`manualUnitPrice`) and read-only ERP orders (`isExternal`).
- A discount setup amount condition compares the pre-promotion line total (`documentAmount`), not the persisted
  order total, which still carries the previous pass's discounts.
- Consumers read the price a customer pays from `discounted*`/`prorated*` fields (`discountedLinePriceWithTax`,
  `proratedUnitPriceWithTax`); `unitPrice`/`linePrice` are before the promotion. `OrderLine.compareAtPrice`
  is the price before every discount. The floor-price check compares the prorated price.
- Any OTHER enabled Vendure promotion (a coupon, one an admin creates) stacks additively on top of this one,
  which could not happen while the price was baked into `listPrice`; create no such promotion without a decision.
- Amount thresholds (`minAmount`, setup amount conditions) are measured BEFORE discounts (list-price line
  totals, shipping and surcharges excluded). A manual-price line gets no discount but still counts toward its
  siblings' weight, amount and quantity (pinned by a unit test).
- The bootstrap only creates the promotion (#374); if staff disable it, it stays disabled and every order-dependent
  discount is off until it is enabled again.
- Size: before #271 the evaluation was linear, about 60 ms per line per mutation (41 lines: add ~2.5 s, adjust ~2.4 s,
  read ~1.9 s). Now `preloadOrderLookups` seeds the memo with one query each for variants (facets, weight, erp id),
  promo rules and base prices (plus one query for the branch default type, only for variants the customer type lacks), so the per-line pass only reads memory. Measured on the local
  contour with `infrastructure/scripts/seed-large-cart.mjs` (200 lines, one cart), before -> after: add of the 41st
  line 2.6 s -> 0.3 s, of the 100th 6.4 s -> 0.5 s, of the 200th 12.5 s -> 0.9 s; adjust at 200 lines 13.2 s -> 0.7 s.
  Supported: at least 200 lines.
- Progress (`tierProgress`) is derived from the order's quantities, independent of prices.
- Catalog progress: `ProductVariant.tierProgress` reads the caller's own active order (null for a guest, 0 of N for an empty cart). It considers only the nearest unreached rung, so a rung weaker than the current discount hides a stronger later one; the storefront also hides the ladder in that case (`useTierProgressView`).

## Qualifying quantity (#514, ADR-010 "qualifying quantity")

A threshold inside one order (weight or amount ladder, promo trigger quantity, setup quantity or amount condition,
tier progress, the next-step hint) counts per line `min(ordered, secured)`. `QualifyingLinesService.forOrder` is the
only source of those lines; no evaluator reads `OrderLine.quantity` for a threshold.

- Before a reservation the secured quantity is the free stock of the servicing branch's warehouses, one location per
  line as reservation allocates it, consumed in line order (`secureLines`); a soft hold is added back. The line's own
  organization stock limits it as in line availability and split by stock (`organizationCap`); goods in transit do not count. No servicing branch or branch warehouse means nothing is secured.
- It is decided per line. A line with a reservation (an active row or a current ERP hand-over) counts the
  reserved quantity; a line without one (added after the reservation, or nothing was reserved for it) counts free stock.
- Only thresholds are limited: a reached discount applies to the whole ordered quantity of the line.
- Prices are re-evaluated on order mutations only; a stock change alone does not reprice the order. The exception:
  a reservation that takes less than ordered re-runs the order-dependent discounts in the same transaction
  (`ShortReservationRepricer`), so the ERP receives the new prices. The decision trace is written in that transaction
  too, and a dearer total re-runs the `on-edit` order checks as a staff line edit does. Unit prices stay. Not for ERP orders or orders
  registered in or queued to the ERP. A changed total writes the public history entry
  `ORDER_REPRICED` and publishes `OrderRepricedEvent` (new proforma invoice versions, after commit).
  Only the order's first reservation reprices (soft holds do not count): after a confirmed reservation a shortage
  is on our side and keeps the discount.
- A paid or authorized order short on its first reservation is repriced too. If a prepayment order became dearer than
  what was paid, the `order.prepayment-unpaid` send check holds its ERP send until the payments cover the total, the
  total is approved, the order is changed or it is cancelled; `Order.unpaidDifference` is what the screens show. A
  client with a payment delay owes the new total (credit checks apply).
- Limitation: no existing payment flow records a second payment for the difference of an already paid order.
- Secured stock comes from the branch's warehouses only. A branch without one has nothing secured (reservation
  refuses it); the default-location fallback of availability reads does not apply.
- Screens show ordered, secured and missing on the cart and on orders not yet in the ERP and not cancelled; an ERP
  or cancelled order has no secured quantity.
- API: `OrderLine.securedQuantity` (Shop), `OrderBenefits.lines` (Admin), `TierProgress.current` (secured),
  `ordered` and `missing`. The next-step hint offers only a quantity that is in stock.

## Decision trace (#481, ADR-010)

When an order is confirmed (the move from `AddingItems` or `Draft` to `ArrangingPayment`), `priceDecisionTraceProcess`
stores one `price_decision_trace` row per priced line, in the same transaction, under the `reserve-order:<id>` lock and
from the rows re-read under it. The numbers come from the same `PriceResolutionService.resolve` pass the promotion
uses (`OrderDiscountService.traceFor` passes a `PriceTraceCollector`); there is no second calculation.

- A row holds the winner (`kind`: ladder, grant, promo, setup or manual; rule id and version), the base price, percent,
  unit price, signed unit amount, and the candidates considered (at most 25 applicable and 25 not, `candidatesTruncated`
  says if more existed) with why each lost (`lower-percent`) or did not apply (`threshold-not-reached`,
  `trigger-quantity-not-reached`, `condition-not-reached`, `grant-scope`; `have` and `need` where measurable).
- The rule version of a ladder or promo rule is a hash of its evaluated fields, of a discount setup its `contentHash`.
- Sets: the key is `(orderUuid, confirmationNo, orderLineId)`. Each capture compares the hash of its decision (customer,
  contract, per line the winner, base, price and quantity; kept in `orderHash`) with the NEWEST set of the order only:
  equal inserts nothing, different writes a new set with the next `confirmationNo`. So A, B, A gives three sets and the
  third is the current one. A stored row is never updated; a later rule change does not touch it.
- `unitPrice` is what the pass computed, `storedUnitPrice` what the line carried at that moment (`captureMismatch` when
  they differ). A manual price is `kind` manual, `ruleId` `manual-price`, the person in `setterErpId`.
- Read: admin `orderLineDecisionTrace(orderId, allSets)`, `ReadOrder` plus the order scope, a hidden order answers as
  not found; not in the Shop API. It returns the newest set, or every set with `allSets`; each row has `confirmationNo`,
  `confirmedAt`, `isCurrentSet`, and staleness flags computed at read time: `matchesCurrentPrice` (the line still carries
  the stored price) and `setMatchesCurrentPrices` (all lines of the set match and the set covers every line of the
  order). A manager price change or a discount edit after confirmation turns them false; nothing is re-captured on other
  transitions, a repeated placement writes a new set only if the decision changed.
- Retention: the scheduled task `price-decision-trace-cleanup` (daily 04:10) deletes traces older than 90 days of
  orders still in the cart (`AddingItems`/`Draft`, never placed) or no longer existing; traces of orders in checkout or placed are kept.
  The cleanup takes no order lock and only removes traces of orders in `AddingItems`/`Draft` or gone, so the only set of an
  order is not deleted once the order is in checkout (a cleanup that overlaps the confirming transaction itself can still
  see the earlier state; practically negligible).

### Waterfall steps (#481)

- Every candidate carries a `step` (setup: `special-terms`, promo: `marketing`, ladder and grant: `operative`) and the best
  of each step is marked `stepWinner`. The overall winner is the largest step winner, the first candidate wins an equal
  percent, so no price changes; all considered candidates stay in the trace.
- The floor includes the **rebate reserve** (ADR-010 decision 8): the most the partner can still earn on the sale. With `r` the
  highest scale rate of every live rebate agreement (active, today inside its period) and joined program of the partner that
  covers the variant (an agreement without a goods scope covers every product; programs cover every product), summed when
  several overlap, and `floorBase = ceil(purchase x multiplier)`: `floor = ceil(floorBase / (1 - r))`, reserve = `floor - floorBase`
  in whole minor units (exact integer arithmetic, rates in millionths). `r >= 100%` is unreadable. The partner is the one the
  buyer counterparty is linked to today; a variant is priced with the reserve only where the call knows the counterparty (order
  floor facts and check, manual price adjustment, below-floor grant scan); the catalog `floorPrice` queries do not. No live
  document or no partner: reserve zero. An unreadable scale, goods scope verdict or an over-large read: the floor is withheld
  (`no-floor`), so the line goes to approval, never silently to a zero reserve. The floor facts sent to the external
  approvals service carry the same reserve and the numbers of the documents behind it (`floorBreakdown`, `docs/external-approvals.md`).
  A counterparty of a live discount grant with `allowsBelowFloor` (not past `validTo`, inside its applicability scope) has the reserve lifted:
  its floor is the floor before the reserve (`BelowFloorExemptionService`, ADR-010 2026-12-23, #529). Agreements and programs follow in #529.
- `orderDiscountShare` is the line's share of the order-level discount (the single `mivend-order-discount` promotion's per-unit adjustment times quantity; 0 for a manual price and for rows stored before it existed); it is not part of `orderHash`.
- Not captured yet: margin context (cost source is not decided) and a scope on trace candidates (added with the first rule that has a scope).

## Markup rules (negative percent, #283)

- A discount setup with a negative percent raises the price (`price * (1 - percent/100)`) and competes by max with every other rule, so it applies only when nothing better matches. No clamping to the list price.
- Orders: `OrderDiscountService` keeps a signed per-unit state and the item action returns a positive adjustment, which Vendure accepts (only negative adjustments are clamped to the line price). Prorated prices, totals, taxes, proforma invoice amounts and the ERP order `totalWithTax` include it.
- Catalog and list price: setups with no condition or a threshold of 0 apply without an order (like price-type rules without a threshold), including markups. A setup with a threshold above 0 depends on the order, so it stays out of the catalog (the same treatment as positive percents) and enters the price through the order adjustment once reached. A contract rule reaches the catalog price only through an order that names the contract.
- A markup is never shown as a discount, markup or saving: no `compareAtPrice`, and the proforma invoice prints the final price with no discount value.
- Known limitation: a setup whose recipient row names a contract is not in the catalog price, because the contract is known only in an order. For such an unconditional setup the catalog price and the cart price differ.
- Tier badges (`discountTiers`, `tierProgress`) come from the price-type ladder only. A discount setup already in the price can match or beat a rung, so a badge may offer a rung that is not better than the current price; this is unchanged by markups and not corrected here.
- A promo rule (`promo-rule` stream) withdrawn in the ERP (inactive or deleted event) is deleted, so it stops applying; a later active event stores it again. Placed orders keep their own Vendure line adjustments (promotion description and amount), so deleting a rule loses no order history; deletion is refused (inbox row fails visibly) if a grant or registry entry references the rule id; until that failed row is handled by hand the withdrawn rule keeps applying. Grants are never created on promo rules, and the check is not under a lock shared with grant creation.
- `DiscountRule.validTo` is nullable only for promo rows; the registry resolver filters those out, so the GraphQL `validTo` stays non-null.

## Discount setup documents (#290, #289)

Counterparty- and contract-scoped discounts and markups come from the ERP as one **setup document** each
(`DiscountSetup`, table `discount_setup`), not as expanded register rows. `DiscountSetupRulesService.getBestPercent`
(called from `PriceResolutionService.resolve`) matches by:

- **counterparty and contract** through the document's recipient rows (an empty counterparty or contract means any; a
  contract row matches only an order on that contract);
- **price type**: a document naming a price type applies only to a customer whose effective price type is that one
  (a markup is relative to a price type); a document without one applies to any;
- **products**: an "all products" flag, the document's product list (one indexed probe per priced product), or a
  dynamic filter evaluated lazily (see "Filter-mode documents" below);
- **condition**: `DiscountConditionKind` maps the ERP condition name to `unconditional` (applies always), `quantity` (summed over the document's product
  list, or all lines for an "all products" document) or `amount` (the whole document amount); an empty condition is
  unconditional and an unknown name never matches;
- the validity window and the active flag.

Several matching documents never stack: the highest percent wins and a negative percent competes by max. Documents
mivend cannot evaluate are stored inactive with a reason and ignored: fixed prices, price groups, bonus lines, set
components, weekday windows, a time window that is not the whole day (00:00:00 to 23:59:59 UTC, either bound may be absent), reference conditions, dynamic product filters with a field or comparison mivend does not evaluate, and any non-default value of an
attribute mivend does not read (markup type, pseudo documents, product-line attributes).
Quality, purpose and currency are ignored by design: they never restrict a discount. A document line with its own percent (`discount_setup_product.percent`) overrides the header percent for that product; other members use the header percent. A negative line percent (markup) stores the document inactive; a line `limitPercent` is not applied, like the header one; line percents of an all-products document are not stored (none exist). A positive percent with a markup type is therefore never a discount. Opaque ids are compared only to empty, never by name.
Details and field accounting: `docs/ai/erp-streams-map.md`.

- **Catalog vs cart**: the catalog has no order, so `loadRules` runs with an empty contract and matches only recipient
  rows whose contract is empty (any counterparty or the customer's own, any contract). The catalog price therefore
  includes documents addressed to the customer or to everyone without a contract. A document whose recipient names a
  contract is applied only by the cart and the order (contract known), so the cart or order price can be lower than
  the catalog price. This is deliberate, not a bug.
- **No-condition kind**: the ERP name for "no condition" is a `discount_condition_kind` row with metric `unconditional`
  (bootstrap row); it applies at any quantity and amount, catalog included, exactly like an empty condition.
- **Unknown condition**: a condition name missing from `discount_condition_kind` stores the document inactive with the
  reason `unknown condition <name>` and a warning log; the inbox row settles as a noop. To enable it, insert the kind row
  (`erpName`, `metric` of `quantity` or `amount`); the document is re-evaluated when the ERP sends a newer version.
- **Operation kind**: only kinds listed in `discount_operation_kind` (seeded: by-product-list percent documents) are
  evaluated; any other non-empty `operation_kind` is stored inactive with `unsupported operation <name>`. Add a row to enable one.
- **No recipients**: a document with an empty recipient list is stored inactive (`no-recipients`) until the ERP confirms
  that an empty list means everyone.
- **Version order**: a tombstone or unposted document older than the stored version is a noop (a replay); at an equal
  version it applies only while the row is still active; only a strictly newer upsert reactivates.
- `limit_percent` is deliberately not applied (#292). Despite the name it is not a percent: the ERP treats it as a cap on the discount (markup) amount per unit, 0 meaning unlimited; every prod document has 0 or null. Apply it only if documents with a non-zero cap appear and the owner asks.

**Filter-mode documents (#296).** The ERP sends a dynamic selection as a flat list of ANDed conditions; mivend
evaluates it lazily over the products in play and never materialises members, so a manufacturer or category change
needs no recompute.

- _Write time_: `classifySelectionFilter` (`packages/shared`) normalises the filter into term rows
  (`discount_setup_filter_term`, `retro_bonus_rule_filter_term`: field, hierarchical, negated, refs) and decides
  evaluability once. Supported: fields `Номенклатура.Производитель` and `Номенклатура` with the comparisons Равно,
  НеРавно, ВСписке, НеВСписке, ВИерархии, НеВИерархии, ВСпискеПоИерархии, НеВСпискеПоИерархии; on the counterparty side
  (retro-bonus) `Контрагент` with the non-hierarchy comparisons. Anything else stores the document inactive with
  `unknown-filter-field`, `unknown-comparison`, `unsupported-comparison` (hierarchy on a counterparty),
  `unknown-value-type`, `invalid-values` or `empty-filter` (a filter-mode document with no conditions and no all flag
  never applies). Retro-bonus reasons are prefixed with the side (`product-`/`counterparty-`).
- _Read time_: `DiscountSetupRulesService` loads the terms of the matching filter setups and resolves their refs
  (manufacturer by `manufacturer.externalId`, category by slug `cat-<ref>`, product by `product.customFieldsExternalid`),
  reads one attribute row per product in play (manufacturer, own category and all ancestors through
  `collection_closure`, from the product's `category` facet value) and evaluates in memory. The result is the member
  set a list document would produce, so catalog, cart and order share one evaluator and the thresholds and
  max-percent logic are untouched.
- _Fail closed_: an unresolved ref (category, product or manufacturer not synced) makes a negated term false; a
  hierarchy comparison on a manufacturer needs every ref to be a stored manufacturer; an unknown comparison never
  applies; a product without a resolved category matches no category term. **A negated term also needs a known
  attribute**: НеРавно/НеВСписке on the manufacturer is false for a product with no manufacturer, and
  НеВИерархии/НеВСпискеПоИерархии is false for a product with no category facet value, because the ERP may hold that
  product under the excluded manufacturer or group. Negation on product identity (НеРавно, НеВСписке on an item) needs no
  attribute.
- _Limits_: no manufacturer tree is stored (hierarchy on manufacturers behaves as in-list); counterparty hierarchy is
  not evaluated (no `counterparty-groups` stream); other fields (supplier, parent, nomenclature group) and comparisons
  (greater/less, contains, interval) stay inactive. Retro-bonus stays display only: the counterparty side narrows
  `retroBonusRules`, the product side is only validated and stored.
- _Existing rows_: discount documents stored before this change as `product-filter` are reclassified once at server
  start from the stored filter. Their recipients were not stored while the document was inactive, so an evaluable one
  gets `awaiting-redelivery` (its stored version is reset). **What the owner must do after the deploy: have the ERP
  resend the filter-mode discount documents (a replay of the `discount-setup` stream), nothing else.** Any redelivery
  of such a document, at any version, activates it. Documents that stay `awaiting-redelivery` were not resent. Retro-bonus
  rules keep their members and are fixed in place, no resend needed.
- _Wire shape_: a condition value is a `SourceFieldValue`; in proto JSON a reference is `{"refId": "<uuid>"}`. Any other
  value kind (string, number, enum) stores the document inactive as `unknown-value-type`.
- _Query cost_: with only filter documents a 100-line cart costs 4 queries in total (rules, terms, ref resolution, product
  attributes) through the per-request `LookupMemo`. A catalog page costs the same 4 however many products it has: the
  variants of a page are resolved concurrently and `BatchLoader` collects their product ids within a 5 ms window into one
  attribute query. Products that reach the loader in separate windows (a slow variant) add one query per extra window;
  results stay correct. Asserted in `discount-setup-filter.int.test.ts`. Every lookup is indexed
  (`collection_translation.slug`, `manufacturer.externalId`, `product.customFieldsExternalid`, `collection_closure`
  both columns, facet-value joins), so no index was added. Wall-clock timing is left to the first run on a populated database.
- _Retro-bonus display_: `retroBonusRules` returns a rule whose product or counterparty side is not evaluable with
  `inactiveReason` set (visible to the manager); nothing else reads retro-bonus rules (no accrual or grant logic
  depends on them), and the portal does not use `allProducts`, so such a rule is never presented as covering all products.
  The manager order card reads them through `orderRetroBonus(orderId)` (same gate as `retroBonusRules`, plus the order's
  visibility): per line the deepest percent among active, in-period rules whose product list or `allProducts` flag covers the
  product, with an amount only for a rule without a threshold. A product-side filter rule is never evaluated for it. Display only.

The manager portal reads these documents through the admin queries `discountSetups` and `discountSetupCounts` (read-only; statuses running, expiring-soon, upcoming, expired, inactive are disjoint). Visibility rules: "Who sees which ERP discount" in `docs/access-control.md`.

### Flat discounts report (#288)

The admin query `flatDiscountReport` lists, for management review, every flat setup: active, running now, positive percent, no end date, and an
unconditional condition (empty, a kind with metric `unconditional`, or a quantity/amount kind with threshold 0). It is grouped by partner (the commercial
unit, current link only; a retired partner is not followed to its merge target): one row per partner with its counterparties and their flat discounts underneath (percent, ERP document, start date, last order
date); counterparties without a partner form one row without a name. A setup for everyone names no counterparty and is not in the report.
Reads are bounded: partners are paged on the server, the lines come from one window query per page (50 per partner, `discountCount` is the real total)
and the last order dates from one grouped read per page. Visibility follows "Who sees which ERP discount"; it needs `ReadCatalog` and the right to see client names.
Removal stays in the ERP. No rule application changes.

**One percent per line.** `PriceResolutionService.resolve` takes one percent per source (price-type rules, marketing promos, ERP setups) and `decidePercent`
picks one (the largest, or the owner's priority/stacking rules); within the setups the best percent wins and they never stack. The order adjustment is only the
difference between the stored list price (the catalog price, which already holds a threshold-0 setup) and the resolved price (`OrderDiscountService.compute`),
so a flat setup is not applied twice in catalog, cart and order totals.

An activity filed for several price types writes one rule set and one grant per type under one document id and one budget. The below-floor scan at filing reads the first type only; lines of the other types that fall under the floor are still stopped by the order floor check.
