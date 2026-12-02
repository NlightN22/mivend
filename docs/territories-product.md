# Territories: primary and product responsibility (concept)

Concept and business rules, plus the technical design of #446. It extends `docs/territories.md`. Status: slice 1 (server) is
built; slices 2-4 are open. The slices are listed under Design and must keep the principles below.

## Situation

One counterparty can be served by several managers: the primary manager for the general range and a dedicated manager for
a brand or a product line (some customers are served this way). Both responsibilities are kept, with no duplicate counterparty
and no break of the one-primary-territory rule.

## Model

One entity "territory" with two types:

- **Primary**: assigns counterparties to the primary manager and covers the whole range not owned by a product territory
  of the same counterparty.
- **Product (overlay)**: assigns counterparties to a dedicated manager for a defined range. Own members, assignee,
  history, and its own plan.

Common fields: name, type, status, department, sales channel, members and their periods, assignee and history.
A product territory also has a range: brands, product groups, single products, exclusions. A price list is a pricing
tool, never the key of responsibility.

## Hard cuts and strict uniqueness

The slices that make responsibility unambiguous are fixed in data: **department x channel x counterparty x product x
validity period**. Every membership and every range has a start date and an optional end date.

- **Primary**: each active counterparty of a controlled department and channel has exactly one primary territory on any
  date. Two overlapping primary memberships are forbidden.
- **Product**: a counterparty may be in several product territories only if their product sets do not overlap on a date
  inside the department and channel. Uniqueness is checked on the effective set of products, never on brand or group
  ids alone (different rules can cover the same products). Overlapping ranges are allowed between territories with
  disjoint members or disjoint periods.
- **Priority**: a product territory wins over the primary one; the primary one receives the remaining range of that
  counterparty. No product territory is not a coverage violation.
- **Coverage invariant (KPI)**: for every active counterparty and every product inside a department, channel and date,
  exactly one responsible territory and one responsible manager are defined once assignees are set correctly.

Overlap checks run at creation, change and coming into force, for member additions and moves (bulk included), range
changes, period changes and restores, and when ERP product classification changes. A conflict shows the counterparty, the
overlapping range, the territories and the overlap period. Uniqueness is guaranteed on the server, also under concurrent
changes. Conflicts caused from outside (ERP reclassification) are detected and reported to those responsible; how they
are resolved in the meantime needs its own decision.

## Coverage KPIs to track

- Active controlled counterparties without a primary territory (the "without territory" list).
- Product overlap violations (a separate violation type, never mixed with the line above).
- Counterparties outside an approved plan ("outside the plan" is a different state from "without territory").
- Share of (counterparty x product) pairs with exactly one responsible territory.

## Plans and facts

Separate commercial responsibility, no double counting. The fact is split by sales lines, not by document: each line
gets its territory by department, channel, counterparty, product and operation date; a line in the range of a product
territory of the customer belongs to it, otherwise to the primary one. Plans use the same range split; consolidation
removes double counts. Example: a customer turnover of 1,000,000 with 200,000 in the range of a product territory gives
800,000 to the primary manager, 200,000 to the product one, 1,000,000 in total. Debt stays on the counterparty. Approved
plans are not changed automatically when members or ranges change; the approved members and range are versioned.

## Life cycle and moves

Members are kept continuously with a start and an optional end date. A new customer after plan approval is shown as
outside the plan. An active customer is never left without a primary territory; closing without a move is only for a
closed or inactive customer. A move between primary territories does not end product assignments (a change of department
or channel needs a compatibility check). Product moves are controlled and checked for range overlap; ending product
responsibility returns the range to the primary territory. Changes take effect on a set date, by default the start of
the next period. History of assignments, ranges and members must restore responsibility on any date.

A transfer request keeps its number, source and target, counterparties, reason, effective date, status and approver; for
a product move it shows the range transferred, and a partial range move must define both ranges and recheck overlaps.
The approval chain belongs to the common approvals service.

## Design (decided in #446)

Decisions of the owner (2026-12-01) that fix the technical form; the slices below keep every principle above.

- **Type.** `territory.type` is `primary` (default, existing rows) or `product`, set at creation and never changed.
  A member copies the type of its territory (`kind`), like it copies the channel. The unique "one open member per
  counterparty per channel" index applies to `kind = 'primary'` only; product members may repeat a counterparty.
- **Rules (the editable source).** `territory_product_rule`: territory, `exclude` flag, `validFrom`, optional
  `validTo`, and a product filter with the dimensions of the storefront catalog that the database can evaluate:
  groups (collections, the subtree is already in the membership), brands (manufacturers), properties (facet values:
  OR inside one property, AND between properties), a name part, the weight, and an explicit product list. A rule
  is a filter, not a list of products; the effective set is computed from it. A change closes the old rule and opens
  a new one. The filter is evaluated in Postgres by one function shared by the preview and the rebuild, never by the
  search backend (it is not a source of truth and may lag).
- **Materialized range.** `territory_product_range`: territory, product, `validFrom`, optional `validTo`, rebuilt for
  one territory when its rules change (included rule periods minus excluded rule periods per product, computed with
  date multiranges), and for the territories whose rules touch a manufacturer or collection when the ERP classification changes.
- **Uniqueness.** `territory_counterparty_product`: counterparty, product, territory, period, one row per member
  period crossed with a range period, product territories only. A database exclusion constraint (`btree_gist`) on
  (counterparty, product, daterange) makes an overlap impossible to save, also under concurrency; the service takes the
  channel lock first so a conflict comes back as a readable error (counterparty, number of products, the territories,
  the overlap period) and not as a constraint failure.
- **Primary stays the remainder.** No rows are materialized for the primary territory: it owns what no product
  territory of the counterparty owns on that date.
- **Classification change.** The materialized set is never rewritten behind the owners. A reclassification that would
  make two ranges overlap, or leave a product without a territory, is recorded as a product-coverage violation
  (own table, own types, never mixed with the counterparty coverage) and the responsible are notified.

### Limits (a rule that is too broad is refused, never saved)

A filter can match most of the catalogue, and the uniqueness table grows with members x products, so the size is
bounded before anything is written:

- A rule change is first previewed: `previewTerritoryProductRules` counts the effective products, the resulting
  (member x product) pairs and the conflicts with a count capped at the limit plus one, so a huge filter costs one
  bounded query and nothing is saved.
- Limits (constants in the plugin, documented here, raised only with the owner): 50 rules per territory, 500
  explicit products per rule, 10 000 effective products per territory, 500 000 (member x product) pairs per
  territory, a name part of at least 3 characters. Over a limit the change is refused with the counted size and
  the limit; the owner narrows the filter or splits the territory.
- A rebuild runs inside the limits in one transaction under the channel lock; a rebuild after an ERP classification
  change runs in the background, territory by territory, and records a violation when the new size would exceed a
  limit instead of writing a huge set.
- The total size of `territory_counterparty_product` is shown in the coverage section of the portal (slice 3) so the
  growth is visible before it hurts.

### Slice 1: what is built

- Plugin `territories`, migration `1791618800000-territory-product-ranges.ts` (also creates `btree_gist`).
- `territory.type`, `territory_member.kind`; the open-member unique index covers `kind = 'primary'` only. The primary
  queries (add, fill, coverage cards, "without territory", the daily task feed, transfers) read primary members only.
- `territory_product_rule`: `exclude`, `validFrom`, `validTo`, `filter` (jsonb). The filter has `collectionIds` (any),
  `manufacturerIds` (any; the source is `product.customFieldsManufacturerid`), `properties` (one list of facet value
  ids per property: OR inside, AND between; a value counts when set on the product or on a variant), `namePart`
  (case-insensitive, any translation), `productIds`; the conditions of one rule are ANDed. Weight is left out: the
  ERP weight is a field of the sales unit on the variant, not a product weight. Evaluation is in Postgres
  (`product/product-rule-sql.ts`); the shared list filter engine does not fit, it filters list rows by operators on a
  query builder, while a rule is a stored fixed-shape object producing periods.
- `territory_product_range` (derived): included periods minus excluded periods per product with `range_agg` and
  multirange subtraction. A change closes the open rules on the chosen day (a rule that has not started ends on its own
  start day), opens the new ones from it, drops the range periods from that day and rebuilds them; periods before the
  day are kept. The same CTE (`effectiveRangeCte`) serves the preview and the rebuild.
- `territory_counterparty_product` (derived): member period x range period, with `channelId` in the key and the
  exclusion constraint `EXC_territory_counterparty_product_overlap` on (counterparty, channel, product, daterange).
  It is refreshed under the channel lock when members are added or closed and when rules change; a conflict is a
  readable `UserInputError` (counterparty ERP id, number of products, the other territory, the overlap period) and a
  `23P01` from the database is mapped to a generic overlap error as a backstop.
- Closing a product member does not need a transfer (ending product responsibility returns the range to the primary
  territory); a product member never needs the "inactive only" rule of the primary type.
- Not in slice 1: transfers of product territories, the classification-change rebuild, coverage KPIs, the portal.

### API (admin, `ReadTerritories` / `EditTerritories`, territory scope)

`createTerritory(input.type)`; `Territory.type` and the list filter `type`; queries `territoryProductRules(territoryId,
includeClosed)`, `previewTerritoryProductRules(territoryId, rules, validFrom)` (counts and conflicts, saves nothing),
`territoryProductConflicts(territoryId)`; mutation `setTerritoryProductRules(territoryId, rules, validFrom)`. The change
journal records `TerritoryProductRule`; the range and the slices are derived and not journaled.

### Slices

1. Model and enforcement on the server: type, rules, the materialized range, the uniqueness table and constraint,
   creation of a product territory, member add and close, range change, conflicts reported, tests (including two
   concurrent writers).
2. Coverage KPIs on the server: product overlap violations, the share of (counterparty x product) pairs with exactly
   one responsible territory, the classification-change detection and the notification of the responsible.
3. Manager portal: type on creation, the range editor, conflicts, the product coverage section.
4. Plans and the fact split by sales lines (`docs/sales-planning.md`), versioned members and range on an approved plan.

## Open design points

- The exact violation states and the notification target of a product-coverage violation (slice 2).
- Relation to #445: the area of a head follows the reporting hierarchy.
- Resolution of a product move between territories (partial range moves) and the approval routes (Work's business).
