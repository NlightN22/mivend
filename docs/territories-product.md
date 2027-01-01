> Target architecture: `docs/architecture/spm/`. This document describes the current implementation until the migration slices land;
> where they differ, the architecture set wins for new work.

# Territories: primary and product responsibility (concept)

Concept and business rules, plus the technical design of #446. It extends `docs/territories.md`. Status: all four slices are
built; what is not is listed under "Not built". The slices are listed under Design and must keep the principles below.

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

Common fields: name, type, status, department, sales segment, members and their periods, assignee and history.
A product territory also has a range: brands, product groups, single products, exclusions. A price list is a pricing
tool, never the key of responsibility.

## Hard cuts and strict uniqueness

The slices that make responsibility unambiguous are fixed in data: **department x segment x counterparty x product x
validity period**. Every membership and every range has a start date and an optional end date.

- **Primary**: each active counterparty of a controlled department and segment has exactly one primary territory on any
  date. Two overlapping primary memberships are forbidden.
- **Product**: a counterparty may be in several product territories only if their product sets do not overlap on a date
  inside the department and segment. Uniqueness is checked on the effective set of products, never on brand or group
  ids alone (different rules can cover the same products). Overlapping ranges are allowed between territories with
  disjoint members or disjoint periods.
- **Priority**: a product territory wins over the primary one; the primary one receives the remaining range of that
  counterparty. No product territory is not a coverage violation.
- **Coverage invariant (KPI)**: for every active counterparty and every product inside a department, segment and date,
  exactly one responsible territory and one responsible manager are defined once assignees are set correctly.

Overlap checks run at creation, change and coming into force, for member additions and moves (bulk included), range
changes, period changes and restores, and when ERP product classification changes. A conflict shows the counterparty, the
overlapping range, the territories and the overlap period. Uniqueness is guaranteed on the server, also under concurrent
changes. Conflicts caused from outside (ERP reclassification) are detected and reported to those responsible; the saved
range stays as it is until they change the rules or apply the gain ("Range gains").

Partner view (#471 P3.5, ADR-003 overlap matrix). A blocked save names the partner (number, name) and the counterparty,
the number of products, the other territory and the period. The page "Gaps and overlaps" (`/territory-gaps`, right
`ReadTerritories`) holds two bounded server lists (`territoryProductOverlaps`, `partnerProductGaps`, shared list filter
engine): territory pairs of one segment that hold one partner today and share products, and active partners of a
controlled segment that sit in no territory of it or have controlled products no product territory serves for them.
Both show a partner only inside the caller's partner scope (the owner's reporting chain); the overlap list also needs
the territory scope. Overlaps cannot normally be stored (saves are blocked), so a row there means drift from outside.

Named product scopes (shared, versioned selections of brands, categories and SKUs): `docs/product-scope.md`. Not yet used by territory rules.

## Coverage KPIs to track

- Controlled partners without a primary territory (the "without territory" list).
- Product overlap violations (a separate violation type, never mixed with the line above).
- Counterparties outside an approved plan ("outside the plan" is a different state from "without territory").
- Share of (counterparty x product) pairs with exactly one responsible territory.

## Plans and facts

Separate commercial responsibility, no double counting. The fact is split by sales lines, not by document: each line
gets its territory by department, segment, counterparty, product and operation date; a line in the range of a product
territory of the customer belongs to it, otherwise to the primary one. Plans use the same range split; consolidation
removes double counts. The read-only total of plans per customer: `docs/sales-planning.md`. Example: a customer turnover of 1,000,000 with 200,000 in the range of a product territory gives
800,000 to the primary manager, 200,000 to the product one, 1,000,000 in total. Debt stays on the counterparty. Approved
plans are not changed automatically when members or ranges change; the approved members and range are versioned, and
the fact follows the day-by-day history, so the former holder keeps the sales before a change (`docs/sales-planning.md`).

**Built (fact only).** `salesPlanFact` of a territory plan splits the customer fact by the ranges: a primary plan
subtracts the lines in the ranges of the customer's product territories, a product plan counts only the lines in its own
range, from order lines or, on the sales (returns-netted) basis, sale lines of the analytics service
(`docs/sales-planning.md`, `docs/analytics.md`). The plan amounts are not split by range (one amount per line).

**Range changes (#457).** A product territory that gains pairs (a range widened, a customer added) leaves a
`territory_range_change` record. The plan revision of the primary territory must acknowledge it before the plan is
submitted, gets a suggested amount for the affected customers, and the plan/fact row shows `rangeChangedOn` until a
revision covers it (`docs/sales-planning.md`, "Range changes and the plan revision"). Approved plans are still never changed by themselves.

## Life cycle and moves

Members are kept continuously with a start and an optional end date. A new customer after plan approval is shown as
outside the plan. An active customer is never left without a primary territory; closing without a move is only for a
closed or inactive customer. A move between primary territories does not end product assignments (a change of department
or segment needs a compatibility check). Product moves are controlled and checked for range overlap; ending product
responsibility returns the range to the primary territory. Changes take effect from today, a transfer from the day of its
approval (`docs/territories.md`, "Effective dates"); nobody picks the date. History of assignments, ranges and members must restore responsibility on any date.

A transfer request keeps its number, source and target, counterparties, reason, effective date, status and approver; for
a product move it shows the range transferred, and a partial range move must define both ranges and recheck overlaps.
The approval chain belongs to the common approvals service.

## Design (decided in #446)

Decisions of the owner (2026-12-01) that fix the technical form; the slices below keep every principle above.

- **Type.** `territory.type` is `primary` (default, existing rows) or `product`, set at creation and never changed.
  A member copies the type of its territory (`kind`), like it copies the segment. The unique "one open member per
  partner across all segments" index applies to `kind = 'primary'` only; product members may repeat a counterparty.
- **Rules (the editable source).** `territory_product_rule`: territory, `exclude` flag, `validFrom`, optional
  `validTo`, and a product filter with the dimensions of the storefront catalog that the database can evaluate:
  groups (collections, the subtree is already in the membership), brands (manufacturers), properties (facet values:
  OR inside one property, AND between properties), a name part, the weight, and an explicit product list. A rule
  is a filter, not a list of products; the effective set is computed from it. A change closes the old rule and opens
  a new one. The filter is evaluated in Postgres by one function shared by the preview and the rebuild, never by the
  search backend (it is not a source of truth and may lag).
- **Materialized range.** `territory_product_range`: territory, product, `validFrom`, optional `validTo`, rebuilt for
  one territory by a managed operation only (rule save, range transfer, range gain): included rule periods minus excluded
  rule periods per product, computed with date multiranges. An ERP classification change rebuilds nothing.
- **Uniqueness.** `territory_counterparty_product`: counterparty, product, territory, period, one row per member
  period crossed with a range period, product territories only. A database exclusion constraint (`btree_gist`) on
  (counterparty, product, daterange) makes an overlap impossible to save, also under concurrency; the service takes the
  segment lock first so a conflict comes back as a readable error (counterparty, number of products, the territories,
  the overlap period) and not as a constraint failure.
- **Primary stays the remainder.** No rows are materialized for the primary territory: it owns what no product
  territory of the counterparty owns on that date.
- **Classification change.** The materialized set is never rewritten behind the owners. A reclassification that would
  make two ranges overlap, leave the saved range with products that no longer match, or give the rules new products, is
  recorded as a product-coverage violation
  (own table, own types, never mixed with the counterparty coverage) and the responsible are notified.

**Shared selection (#460).** This rule shape is the one product selection of territories and KPI product sets, with
separate owner tables. Facts send the rules as conditions only while they still give the saved range
(`docs/product-selection.md`, "Territory facts").

### Limits (a rule that is too broad is refused, never saved)

A filter can match most of the catalogue, and the uniqueness table grows with members x products, so the size is
bounded before anything is written:

- A rule change is first previewed: `previewTerritoryProductRules` counts the effective products, the resulting
  (member x product) pairs and the conflicts with a count capped at the limit plus one, so a huge filter costs one
  bounded query and nothing is saved.
- Limits (constants in the plugin, documented here, raised only with the owner): 50 rules per territory, 500
  explicit products per rule, 10 000 effective products per territory, 500 000 (member x product) pairs per
  territory, a name part of at least 3 characters. Over a limit the change is refused with the counted size and
  the limit; the owner narrows the filter or splits the territory. Only current and future pairs (a slice with no end or
  an end after today) count toward the pair limit, and only products with such a period toward the products limit;
  closed history rows are kept but free.
- A conflict or a violation intentionally names the other territory and its counterparty ERP id to a head who may not
  see that territory, because that is the information needed to resolve the clash.
- A rebuild runs inside the limits in one transaction under the segment lock. An ERP classification change rebuilds no
  territory range: the background detection goes territory by territory and only records violations, over-limit ones among them.
- The size of `territory_counterparty_product` is shown on the product coverage page ("Size of the uniqueness table").

### Slice 1: what is built

- Plugin `territories`, migration `1791619000000-territory-product-ranges.ts` (also creates `btree_gist`).
- `territory.type`, `partner_territory_member.kind`; the open-member unique index covers `kind = 'primary'` only. The primary
  queries (add, fill, coverage cards, "without territory", the daily task feed, transfers) read primary members only.
- `territory_product_rule`: `exclude`, `validFrom`, `validTo`, `filter` (jsonb). The filter has `collectionIds` (any),
  `manufacturerIds` (any; the source is `product.customFieldsManufacturerid`), `properties` (one list of facet value
  ids per property: OR inside, AND between; a value counts when set on the product or on a variant), `characteristics`
  (typed entries `{key, kind: text|number|boolean, contains | min/max | value}` read from `erp_property_typed_value` joined
  to `erp_property` by name; OR inside one key, AND between keys; the table is filled by the property values stream, so until
  its backfill has run a typed include rule matches nothing and an exclude rule excludes nothing: create real rules after it), `namePart`
  (case-insensitive, any translation), `productIds`; the conditions of one rule are ANDed. Weight is left out: the
  ERP weight is a field of the sales unit on the variant, not a product weight. Evaluation is in Postgres
  (`packages/shared/src/product-selection/sql.ts`); the shared list filter engine does not fit, it filters list rows by operators on a
  query builder, while a rule is a stored fixed-shape object producing periods.
- `territory_product_range` (derived): included periods minus excluded periods per product with `range_agg` and
  multirange subtraction. A change closes the open rules today (a rule that has not started ends on its own
  start day), opens the new ones from it, drops the range periods from that day and rebuilds them; periods before the
  day are kept. The same CTE (`effectiveRangeCte`) serves the preview and the rebuild.
- `territory_counterparty_product` (derived): member period x range period, with `channelId` in the key and the
  exclusion constraint `EXC_territory_counterparty_product_overlap` on (counterparty, segment, product, daterange).
  It is refreshed under the segment lock when members are added or closed and when rules change; a conflict is a
  readable `UserInputError` (counterparty ERP id, number of products, the other territory, the overlap period) and a
  `23P01` from the database is mapped to a generic overlap error as a backstop.
- Closing a product member does not need a transfer (ending product responsibility returns the range to the primary
  territory); a product member never needs the "inactive only" rule of the primary type.
- Added by the later slices: product range transfers, the classification-change detection, coverage KPIs, the portal.

### API (admin, `ReadTerritories` / `EditTerritories`, territory scope)

`createTerritory(input.type)`; `Territory.type` and the list filter `type`; queries `territoryProductRules(territoryId,
includeClosed)`, `previewTerritoryProductRules(territoryId, rules)` (counts and conflicts, saves nothing),
`territoryProductConflicts(territoryId)`; mutation `setTerritoryProductRules(territoryId, rules)`. The change
journal records `TerritoryProductRule`; the range and the slices are derived and not journaled.

### Slice 2: what is built

- Table `territory_product_violation` (migration `1791619100000-territory-product-violations.ts`, derived, excluded from the
  journal): `uuid`, `type` (`overlap`, `lost`, `over_limit`, `gain`), `territoryId`, `otherTerritoryId`, `counterpartyId` (the first
  counterparty of an overlap), `productCount`, `dedupeKey`, `status` (`open`, `resolved`), `detectedAt`, `resolvedAt`. A
  partial unique index on `dedupeKey` where `status = 'open'` keeps one open row per key: `overlap:<territory>:<other>`,
  `lost:<territory>`, `over_limit:<territory>`,
  `gain:<territory>`.
- Detection compares, from today on, the effective set of the stored rules (the slice-1 CTE) with the materialized range
  and never writes the range or the slices. `lost`: a product's stored periods are not inside the fresh ones (a product
  left the rules or the catalogue; it stays in the saved range until the rules are saved again). `overlap`: the fresh pairs hit slices of another territory of the same counterparty.
  `over_limit`: the fresh set exceeds a slice-1 limit (then overlaps and gains are not evaluated). `gain`: from the next
  today on, the rules give a product a period the saved range does not hold ("Range gains").
- One territory is detected in one transaction under the segment lock (rules, range and members are read under it); the open
  rows are upserted with `INSERT ... ON CONFLICT`, and open rows whose key is no longer found are resolved
  (`resolvedAt`), so a rule change that restores consistency resolves the violation on the next run. An inactive territory
  resolves its own.
- Scheduled task `territories-product-coverage` (every 30 minutes, worker, central instance only) rebuilds the
  controlled ranges, measures the uniqueness table and, between the two, runs the detection territory by
  territory in batches of 100; a failing territory is logged and the run fails after the others are done.
- Notification type `territory.product-violation` (not sent for a gain, which is a Work task; `NotificationSender`, registered by the plugin, label and description in
  the manager `notificationSettings`): sent to the head and the current assignee of the territory and, for an overlap, of
  the other territory, once per new violation (an update of an open row sends nothing). Like `territory.unassigned` it has
  no enabling date after the release: nothing is sent until the owner sets a date in System settings, Notifications.
- Scope: a violation is visible to whoever sees its territory or the other territory of an overlap.

#### API (admin)

`territoryProductViolations(options)` (`ReadTerritories`; `take`, `skip`, filter by `type`, `status`, `territoryId`,
`detectedAt`, sort by `detectedAt`, `type`, `productCount`; newest first; territory, other territory and counterparty
display fields); `territoryProductCoverage` (`ReadTerritories`: number of active product territories, open violations by
type, controlled counterparties, active products, pairs, pairs with one territory, pairs without, `coverageShare`);
mutation `recheckTerritoryProductCoverage(territoryId)` (`EditTerritories`, territory scope) runs the detection for one
territory and returns its open violations.

#### Coverage KPI

A pair is counterparty x segment x active product (not deleted, enabled) over the active counterparties of the controlled
groups and their subgroups; a manager scope has no control numbers, a head counts the counterparties of the own team (as the
coverage cards do). Responsible = the product slice of today if one exists, else the primary territory. Pairs with one
responsible = primary counterparties x products + slices of counterparties without a primary territory; the rest have none
(a slice and a primary never double count). Computed by aggregate SQL, never by enumerating the pairs; kept apart from the
counterparty coverage cards. "Outside the plan" needs plans: `territories.md`, "Outside the approved plan".

### Slice 3: what is built

- Create form: type choice; a product territory opens on the Range tab after creation. List: Type column and filter.
- Card of a product territory: Range tab (rules summary, editor, debounced preview with the limit state, Save gated by the
  preview), a Transfers tab and range transfers (`docs/territories.md`, "Product range transfers"); members of a product territory are not offered a transfer. The page "Product coverage"
  (`/territory-product-coverage`): KPI cards from `territoryProductCoverage`, the violations list (server paging, sort and
  filters by type, status, territory and detected date) and a per-territory Recheck behind `EditTerritories`; type and status
  labels are translated by code.
- Pickers use the admin queries `collections`, `facets` and `products` (they need a catalogue read right besides the territory
  rights) and `manufacturers(search, ids, take)` of the territories plugin (`ReadTerritories`): `id` and `name` of the brands,
  `take` capped at 50, `ids` at 200; by `ids` any brand (a saved rule keeps showing an inactive one), by search only active ones.
- `previewTerritoryProductList(territoryId, rules, search, skip, take)` (`EditTerritories`) returns one page
  (`take` at most 50) of the effective products of a draft rule set (id, name, code, brand name) with `totalItems` capped at the
  products limit plus one; a search needs 3 characters and matches the name or the code. It reads the same final-range CTE as the
  preview counts and saves nothing.

### Slices

1. Model and enforcement on the server (built): type, rules, the materialized range, the uniqueness table and constraint,
   creation of a product territory, member add and close, range change, conflicts reported, tests (including two
   concurrent writers).
2. Coverage KPIs on the server (built): product coverage violations, the share of (counterparty x product) pairs with
   exactly one responsible territory, the classification-change detection and the notification of the responsible.
3. Manager portal (built): type on creation, the range editor, conflicts, the product coverage section.
4. Plans (built): fact split by order or sale lines, frozen members and ranges (`docs/sales-planning.md`).

## Controlled product ranges (decided with the owner, 2026-12-03)

Why: the product coverage page showed nothing because the system did not know which products of which customers must be
served by a product territory. A **control** says it: *for the customers of the controlled groups of a segment, the
products of this range need a product territory of that segment*. A pair (customer, product) of the control that no
product territory of the segment serves today is an **uncovered pair**, the coverage problem the page reports. The
primary territory still serves everything else; a control is a monitoring rule, it never assigns anything by itself.

- **Rules.** One controlled range per segment, written with the same rules as a territory range (groups, brands, properties,
  typed characteristics, name part, explicit products; include and exclude; validity; the same limits). Table
  `territory_product_control_rule` (channelId, exclude, validFrom, validTo, filter jsonb, uuid) mirrors
  `territory_product_rule`; the materialized range `territory_product_control_range` (channelId, productId, validFrom,
  validTo) is rebuilt on every rule change with the shared `effectiveRangeCte`, under the segment lock, and brought up
  to the rules by the background pass ("Reclassification"). The editor, preview
  and limits are the territory range ones, keyed by the segment instead of the territory.
- **Who sets it.** The holder of the right that sets the controlled groups of a segment; it lives on the Sales segments page
  (Planning menu) beside "Controlled groups".
- **Reclassification.** A control assigns nothing, so unlike a territory range it follows the ERP by itself: the
  `territories-product-coverage` pass rebuilds it segment by segment under the segment lock, from the current day on and
  never backdated. Only the products whose current or future periods differ from the rules are rewritten; past periods
  stay. There is no responsibility to confirm, so there is no violation, manual apply here.
- **Limits and failures of that rebuild.** The products limit of a controlled range counts only products with a period
  from today on (ended history is free), on a rule save, its preview and the rebuild. Over the limit the saved range is
  kept; an error keeps it too, fails the task run and is retried. Both are stored per segment (`territory_product_control_refresh`: status `ok`,
  `over_limit` or `failed`, last check, last change) and shown on the product coverage page
  (`productControlRefreshStates`, `ReadTerritories`); a successful pass or rule save clears them. The range is derived
  data, so the change is not journaled.
- **Uncovered pairs** are counted, never enumerated: controlled customers x products of the control range today, minus the
  rows of `territory_counterparty_product` (segment, today) inside that set. The page lists customers with their number of
  uncovered products (search by name, paging, a drill-down of the products of one customer) and shows the totals as cards:
  controlled range products, uncovered pairs, customers with an uncovered product. Visibility follows the territory scope
  (a head sees his team's customers).
- **Preview before save** shows the number of products and uncovered pairs the draft would give; saving a range over the
  limits is refused like a territory range.
- **No notification or violation row in the first step**: the page is the control. A scheduled alert can follow when the
  owner asks for it.

## Size of the uniqueness table

There is no limit on the whole table, only the pair limit of one territory, so the page shows the largest territory
against that limit (a warning from 80%), the current and future pairs of all territories and all rows with history. The
background pass counts them into one row (`territory_product_size`); a page view reads that row
(`territoryProductSize`, `ReadTerritories`), so the numbers are up to one pass old. The largest territory is named only
for a caller who sees every territory. A limit on the whole table would be a new rule for the owner to set.

## Range gains

A gain is a product the saved rules of a product territory give that the saved range does not hold, typically after the
ERP changed its group, brand or characteristics. It is measured from today (`docs/territories.md`,
"Effective dates"): what is missing before today is never applied and is not reported.

- **Managed operation.** `applyTerritoryRangeGain(territoryId, effectiveDate, confirmation)` (`EditTerritories`,
  territory scope), under the segment lock, adds only the missing periods from today on, rebuilds the uniqueness
  slices, writes a `territory_range_gain_application` record (journaled, so the person is known) and rechecks the
  violations, all in one transaction. Nothing before the
  day changes, and nothing is removed: lost products are a separate matter. The slice refresh records the range change
  the primary plans read.
- **All or nothing.** The day and the confirmation must equal the preview (`TERRITORY_RANGE_GAIN_CHANGED`; the
  confirmation is a digest of the exact products and periods, checked against the written rows), the range must stay
  inside the limits, and no customer may hold a gained product in another territory.
- **Preview.** `territoryRangeGain(territoryId, search, skip, take)` (`ReadTerritories`): the day, the count, the
  confirmation, conflicts, limit flags and one page of the gained products.
- **Portal.** The product coverage page lists gains among the violations; "New products" opens the list with "Apply from
  today".
- **Transfers.** A range transfer is blocked (`source_drift`, `target_extra`) while either side has an unapplied gain.
- **Task.** See `docs/external-approvals.md`, "Range gain task".

## Not built

- Plan amounts are not split by product range.

Approval routes are Work's business; the area of a head follows the reporting hierarchy (#445).
