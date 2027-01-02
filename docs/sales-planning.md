> Target architecture: `docs/architecture/spm/`. This document describes the current implementation until the migration slices land;
> where they differ, the architecture set wins for new work.

# Sales planning (SPM)

Concept and architecture for planning sales in the manager portal. It fixes who owns what, the shape of a plan and
its lifecycle, so the work can be staged. The product concept it is derived from covers more (forecast, growth
drivers, opportunities, KPI pay); those are later stages and are only placed here, not designed.

## Decisions (owner, 2026-11-28)

1. **Plans are hierarchical and reach the customer.** The first planned measures are turnover (sales amount) and gross
   profit. A department head sets targets down the org tree; each manager plans his or her own customers; a brand is not
   a level of the tree: it is expressed by a KPI whose filter is a set of brands (decision of #432). Planning is top-down and bottom-up with a visible gap.
2. **Fact comes from the analytics service, never from mivend.** Both bases exist and a plan picks one: order
   turnover (`GetOrderTurnover`) or sales documents net of returns (`GetSalesTurnover`). Mivend does not aggregate or
   edit facts.
3. **Approval goes through the external approvals service only.** 
4. **Plans in the ERP are a later seed.** The ERP register of sales plans is not exported today; the Integration
   Service is asked to export it and mivend seeds history from it.

## Ownership

| Piece | Owner | Notes |
| --- | --- | --- |
| Plan, versions, lines, allocation, status, audit | mivend (PostgreSQL) | A business document with an org tree, owners and an approval; not an analytics table. |
| Fact (turnover, sales net of returns) | analytics service | Read over gRPC, ready aggregates. |
| Gross profit | analytics service | Cost per sold line on the sale date (`GetGrossProfit`, sales basis only). Mivend does not compute margins; see "Gross profit fact (#459)". Every call names its customers, so it is sent without an organization split. |
| Forecast, potential | analytics service (later) | Dated, with a method and history; never overwrites a plan. |
| Approval process | external approvals service | `POST /api/v1/approvals`, result event `approval.completed.v1` with `entityId` and `entityVersion`. |
| Historical plans | ERP, through the Integration Service | Seed only; the register is not exported yet. |

Plan, forecast, fact and potential are independent entities. A change of forecast never changes an approved plan.

## Model

The tree is fixed: department, then the department head (`head`), then the manager and the partner. A department
splits into departments and heads, a head into managers, a manager into partners; the top is
always a department line and every child keeps the KPI of its parent (every line is per KPI, the KPI code is in `metric`). A head line carries the ERP id of the head, like a
manager line carries the manager's.

- **Plan**: logical plan of one org unit and one period. `uuid`, a numeric human `number` from a sequence (documents
  of one plan are numbered `<number>-NN` by revision), `periodStart`, `periodEnd`, `departmentErpId`, `ownerId`,
  `parentPlanId` (the plan of the parent department; null at the top).
- **PlanVersion**: one revision. `versionNumber`, `status`, `basis` (`orders` or `sales`), `justification`,
  `createdBy`, `approvedBy`, `approvedAt`, `previousVersionId`, and a **snapshot**.
- **PlanLine**: `versionId`, `parentLineId`, `kind` (`department`, `head`, `manager`, `partner`), the subject id of
  that kind, `metric` (the KPI code, e.g. `turnover`), `unit`, `currency`, and three amounts: `target` (from above),
  `proposal` (from the line owner, bottom-up), `amount` (the value that counts; defaults to `target`).
- **Snapshot**: written when the plan is created and kept through revisions: `kpis`, the KPI definitions the plan picked
  (name, unit, additive flag, fact source, definition version, and for each filter the code of its slice set), `sets`, each slice set the
  plan uses stored once (dimension, name, and the members valid in the plan period as runs of months with the same members), plus the
  allocation method and the baseline. An approved plan and its fact never change when a KPI or a set is edited later.

- **Planning model** (#471 P4.2, ADR-004): the shape of a plan. `planning_model` (`uuid`, generated `code`, `kind`, `name`,
  `granularity` = `month`, `active`, `system`) with ordered key columns in `planning_model_dimension` (position 0 is the
  period, `month`). Model kinds (financial, territory, partner, distribution), dimension kinds (month, company, department,
  territory, partner, brand, product group, segment) and the allowed/required dimensions per kind are reference rows
  (`planning_model_kind`, `planning_dimension_kind`, `planning_model_kind_dimension`), seeded idempotently by the migration
  and by the bootstrap of synchronize contours. Every plan has `modelId`; all plans made so far are on the system model
  `system-territory` (month, department required, territory optional). Admin API: `planningModelKinds`, `planningModels`,
  `planningModel` (`ReadSalesPlans`), `createPlanningModel` (`ManageSalesPlanKpis`, a shared right that is temporary until a dedicated planning-model right exists). Production gets the seed from the migration only (a frozen copy of the SQL); the bootstrap seeds synchronize contours and is skipped when `NODE_ENV=production`. Plans read the model: a financial model makes a company plan (`docs/sales-planning-company-plan.md`), a distribution model a distribution plan (`docs/sales-planning-distribution-plan.md`); other kinds are not built.
- **Composition policy** (#471 P4.4, ADR-004): `planning_model.compositionPolicy` is FIXED, DYNAMIC or HYBRID; a new model starts with
  `planning_model_kind.defaultCompositionPolicy` (financial DYNAMIC, territory FIXED, partner DYNAMIC, distribution FIXED);
  the system model and every model made before P4.4 are FIXED, which is what a territory plan does (participants frozen on the
  composition day). `setPlanningModelCompositionPolicy` (`ManageSalesPlanKpis`) changes it under the model lock; a system model is refused.
  A plan freezes `snapshot.composition` (`modelUuid`, `policy`, KPI `definitionVersion`s) at creation and revisions keep it, so
  a later change of the model never rewrites a plan; `SalesPlan.compositionPolicy` shows the frozen one. The transfers panel of a plan names the policy.

Org units come from `Department.parentErpId`, managers from the customer's assigned manager, customers from the
counterparty. Slices that overlap (brand and product group) are never summed as independent volumes: each KPI is its own measure with its own lines.

## Chain, visibility and cycle windows (owner 2026-12-31)

One chain: company target per KPI and slice, assigned by the general director to the heads of the territories; each head splits it over managers and partners. Every level shows the own amount, the distributed part and the remainder (information only). A person sees the own line and the lines below it, never a peer's plan. The assigned amount is pinned in the head's top line; it changes only by a new edition of the company plan. Territories give coverage (one primary territory per partner and segment); a department plan without a territory is not offered for new plans. A partner with a long order cycle or tenders is planned in the same monthly plan: its line may carry a cycle window (a run of months up to one year) with one target spread over the months, and the fact is shown per month and cumulative over the window. Decision record: `docs/architecture/spm/adr-004-planning.md` ("chain and cycles"). Built: `docs/sales-planning-cycle-windows.md` (queries `cycleWindows`, `cycleWindowProgress`, `partnerCycleProfile`; mutations `saveCycleWindow`, `removeCycleWindow`, `setPartnerCycleProfile`; read right to read, `EditSalesPlans` to write; errors `CYCLE_WINDOW_OVERLAP`, `CYCLE_WINDOW_RANGE`, `CYCLE_WINDOW_EXPECTED_MONTH`, `HISTORY_UNAVAILABLE`, `NO_BASIS`). The default order cycle from order history is not built: the analytics contract has no order list.

**UI of the chain (#471).** One create page (`/sales-plans/new`, the old company URL redirects) starts with the level: whole company (disabled with a reason without the company-wide scope) or a territory of the caller; no department-only plans are offered, the period is a month and the basis is sales. The company plan card has an "Assignment to territory heads" table (one row per active territory with its head, an amount per additive KPI, the assigned sum and the not assigned part, information only), editable in a draft and read-only once approved. The company gap shows `assignedToHeads` and `notAssigned`. In a territory plan the head line and the top line show the assigned amount read-only with a "set from above" hint; `PLAN_AMOUNT_PINNED` is translated by code and names the assigned amount.

## Any KPI on every level (owner rule, 2027-01-01)

A KPI is defined once in the registry and then works on every level of the hierarchy: company, heads of territories, managers, partners.
A form, a reader or a level that offers fewer KPIs than the registry is a defect, unless the gap is listed with its reason and the owner's
word in the exceptions table of the `planning-kpi-levels` skill (which also holds the checklist for a new KPI kind, unit or calculation
method and the level matrix test). Today's open gaps there: weight and count KPIs in the company create form, weight fact on company,
head and distribution lines.

## Weight KPIs (#534)

Unit `weight_kg`, fact source `sold-weight`, additive. A plan line holds the weight as an integer number of grams (kilograms x 1000), so allocation,
reconciliation and sums use the integer arithmetic of money. The fact is the kilograms of shipped sales net of returns (analytics sales lines,
`WeightFactReader`), so a weight KPI has a fact on the **sales basis only**: an orders-basis plan's row says `sales basis only`, never a silent switch of
the plan (the same rule as gross profit). A plan has one basis, so a brand plan in kilograms is a sales-basis plan and its money KPIs read the sales basis too.

- Read per partner over the days its counterparties are members (the same membership days as the money fact), one call per brand and product category of the
  KPI's slice sets (brand and product group sets; a customer group set or a product rule set is `unsupported filter`), 300 partner sets per call, page cap 60;
  a read over a cap is `fact request too large` for the whole KPI, never a partial figure. Manager, head and department lines are the sum of the partners below.
- Territory plans read the partners below. A **company line** is the sum of the top-line facts of the approved primary territory plans of the same month
  (`CompanyWeightFactService`), each read by the rule above and all sharing one call counter and the page caps; a territory with no approved plan of
  the KPI for the month makes the whole line `territory without plan` (never a zero, never a partial sum), and a territory that cannot be read gives its own
  reason (`fact request too large` for a cap). Product territories are not summed (their partners are in a primary one). Not supported: a plan without
  territory (`unsupported for a plan without territory`), distribution lines, a territory with product ranges (`product range not counted`).
- Count of active partners on the company line: see "Count KPIs", company line.
- Sale lines without a known weight are left out of the figure and counted (`linesWithoutWeight` of the outcome), never silently dropped.
- A weight part goes for approval with a `weight-kg` total (see `docs/external-approvals.md`, Work contract 8.2.0). Liters are not planned.

## KPIs and slice sets (#432)

KPIs are data, not fixed measures; the owner defines them in the Planning menu (KPIs, Slice sets; right `ManageSalesPlanKpis`: general director and superadmin). Every plan
reader (`ReadSalesPlans`) sees the KPI list, the slice set list and their members read-only, and never changes or chooses them.

- **Slice set**: a named list of members of one dimension (`brand` = manufacturer, `productGroup` = category collection, `customerGroup`
  = counterparty group, `priceType`, `organization`). A member has `validFrom`/`validTo`; both are whole months (first and last day), so a month has one
  set of members and rotation is just dated rows (a member can leave and return, never overlapping itself). The add form starts members from the current local month with no end; "no backdating, no future start" is a form rule, the API accepts any month start. A member that has started is ended, not removed, and an end cannot lie before the end of the current month (a past month is never rewritten).
  Names are resolved from the real masters. One set is read by `salesSliceSet(id | code)` (exactly one argument; unknown = not found). A set is edited by the owner only; every change is journaled.
- **Slice set states (#466):** a set is a `draft` or `approved`. Anyone with `ManageSalesPlanKpis` creates and edits a draft and
  sends it for approval (`requestSalesSliceSetApproval`); the approval kind `slice-set.approval` goes through the approvals service
  (`docs/external-approvals.md`), and mivend has no local sign-off step. Only an approved set can be a filter of a KPI (creating or
  editing a KPI) and be frozen into a plan; a KPI whose set went back to draft cannot start a new plan until the set is approved
  again. Adding, ending or removing a member and changing product rules return an approved set to draft and bump its
  `contentVersion`; renaming does not. An approval for an older `contentVersion` is `stale`. Plans already created keep what they
  froze. The migration marks every existing set approved. Each request has its own numeric `number` (`sales_slice_set_approval`).
- **Approval of a KPI**: a money KPI goes up for approval only with the `turnover` or `gross-profit` fact source (the approval contract totals just these, by source, not by KPI code); otherwise its part is refused at submit with `PART_KPI_NOT_APPROVABLE` and shown disabled with the reason. Count and weight KPIs are not affected.
- **KPI definition**: code, name, unit (`money`, `count`, see "Count KPIs", or `weight_kg`, see "Weight KPIs"; never changed after creation), additive flag, fact source (`turnover`: orders or sales net of returns by the plan basis; `gross-profit`: sales basis only;
  required: a KPI without a fact source is refused at create and update with `KPI_FACT_SOURCE_REQUIRED` (missing) or `KPI_FACT_SOURCE_UNSUPPORTED`; a count KPI gets `activeUnits` from its unit; the migration switched off the KPIs that had none, and a plan version frozen earlier keeps its snapshot, where the fact row still says `no fact source`), at most one slice set per dimension as filters, a validity window, an active flag and a definition version that every edit bumps.
  `turnover` and `gross-profit` are KPIs like any other (gross profit has the `gross-profit` fact source, see "Gross profit fact (#459)").
- **Product sets (#460, dimension `product`):** no members; dated include/exclude product rules of the shared shape
  (`docs/product-selection.md`, table `sales_slice_set_rule`, nothing materialized). Rules start and end on the first day of a
  month (`validTo` is the first day a rule no longer applies). The first definition may start in any month; a later change
  starts after the current month, closing the rules that count from then. At most 50 rules per change. A draft is
  previewed as a count (capped at 10,000, then "more than") and a paged product list. A plan freezes the rules that apply on
  some day of its period (not the products they match); their named ids count against the snapshot limit below. The fact
  is read through the slices call with the compiled rules (`docs/product-selection.md`): customer lines, in a
  territory plan the lines above them as their sums, and in a plan without a territory the manager lines over all the
  manager's customers (`docs/product-selection.md`, "Manager figures") with department and head lines as their sums;
  `empty slice set` when some day of the plan selects nothing.
- **Plan creation** takes `kpiCodes` (1 to 20 active KPIs whose window overlaps the period; a plan covers at most 36 months) and freezes them: the definitions
  and, once per set (however many KPIs share it), the members of the set **for each month** of the period, stored as runs `{from, to, members}` of consecutive
  months with identical members, not as their union (a year with an unchanged set is one run). One plan stores at most 50,000 member ids in all its
  sets and runs; above that the creation is refused with "The slice sets are too large for this period" before anything is stored. The sets of a KPI are locked in id order
  while freezing, so a KPI with several sets freezes one consistent state. A revision keeps the frozen KPIs of the
  version it copies. Lines are accepted only for a frozen KPI.
- **Year and month**: a yearly plan is a plan whose period is the year and carries the annual target per KPI; monthly plans (own period, own department
  and KPI picks) break it down by manager and customer. The link between them is by period; no automatic split is made yet.
- **Fact of a plan over several months** is computed per month over that month's frozen members and added up, so a brand that is in the set for three months
  of a year is counted for three; a monthly plan is the one-month case. A month at the ends of the plan period asks only for the days of the period. One call covers a run of months in which every set of the KPI has the same members (so a year of unchanged sets is one call), cut by the plan period at its
  ends. The calls of one request (KPIs x levels x runs) run at most four at a time; a request that would need more than 200 calls answers nothing (`fact request too large`).
  If one month cannot be answered, is unsupported or has an empty set, the whole figure is `null` with the reason, never a partial sum; a KPI whose set has a
  gap month therefore has no figure for a period that includes it. A fact over several runs needs one currency per KPI: the dominant currency of every
  answer must be the same, otherwise the figure is `null` with `mixed currencies`.
- **Fact filters** (checked against the real analytics requests): on the orders basis a brand set goes to `manufacturer_ids`, a product group set to the
  product category group filter, a customer group set to the customer group filter, an organization set to `organization_ids`; brand and product group put
  the call in line mode (the amount is the sum of the matching lines). On the sales basis the customer group filter and the brand exist (a brand goes to `manufacturer_ids` of `GetSalesTurnover`, v0.35.0; the figure is then the sum of the matching lines of sale and return documents WITHOUT VAT, not the document totals, and corrections are not part of it); a product group or an organization set makes the KPI read over lines through `GetOrderTurnoverBySlices` (basis SALES: `organization_ids` on the request, `manufacturer_ids` and `product_category_ids` per slice, windows cut by `salesWindows`, organizations grouped by the analytics plugin against the 25 s deadline), so these filters work on both bases; a figure the contract cannot answer is `null` with the reason. Such a figure can answer `fact request too large`: each analytics call has a 25 s deadline and one read is capped at `MAX_CALLS_PER_READ` (25) calls. On the sales basis each KPI of a read has its own `MAX_SALES_CALLS_PER_READ` (4) slice calls, so one KPI cannot use up another's budget. A scoped viewer (head, manager) gets `customers hidden` for a line whose customers the scope omits, `analytics unavailable` only when the analytics call failed. A plan without a territory reads its manager lines over lines on the sales basis too. A price type, and any
  dimension the basis cannot take, gives no figure and the row says `unsupported filter`; a set with no members in the period says `empty slice set`; a KPI
  without a source `no fact source`. Never zero.

### Count KPIs (active partner base, #464)

Unit `count`, fact source `activeUnits`, never additive. It counts partners, a partner being active when any counterparty linked to it has a positive shipment net of
returns (no VAT, no services) in a calendar month, restricted to the KPI slice sets; an optional amount threshold
(minor units, empty = any positive net shipment) is a filter for the analytics service. Counting unit, window and
threshold are frozen with the KPI (`count`).

- **Territory plans only** (`COUNT_KPI_NEEDS_TERRITORY`). Lines hold whole numbers (0 to 999999999) in the amount
  fields on department, head and manager lines; there are no partner lines (`COUNT_PARTNER_LINE`). Nothing is summed
  across levels, months or slices.
- **Company line.** A count of active partners has one company figure like turnover: the company form takes a whole number, stored as the
  company line's plan amount (pinned like the other KPIs). A partner has exactly one open primary territory across all segments (unique partial
  index `IDX_partner_territory_member_open_partner`), so the territory counts add up without counting a partner twice. **Fact** = the sum of the
  count facts (the territory top line, latest started month) of the approved primary territory plans for the month (`CompanyCountFactService`);
  one territory without an approved plan, or one that cannot be read, gives the line no figure and its reason (`territory without plan`,
  `analytics unavailable`, `fact request too large`), never a partial sum or a zero. The heads of territories split the figure among themselves
  (`setSalesPlanCompanyAssignments`); the assigned sum and the remainder are information, and a head sees only its own territory. Counts are still
  never added across brands (slices) or months.
- **Total base** of a line (`SalesPlanLine.totalBase`) is the number of frozen members for the composed chain (top
  department, territory head, assignee) and 0 for a line outside it. Planned coverage is computed from it by the
  portal and not stored; a figure above the base only warns.
- **Fact** (stage 2) is the number of distinct active partners of the plan node per started calendar month, from
  analytics `GetActiveUnitCount` (`docs/analytics.md`, "Active unit count"); never derived from turnover.
  - Counting rule: net sales without VAT, no services, the window is the calendar month, `criteria.threshold` is the
    KPI's frozen threshold (unset = any positive net). The frozen slice sets map to the call exactly as the money slices
    map (brands, product groups, customer groups, organizations through `planFactFilters`; product rules through the same
    compiled selection). The call has one include condition and independent exclude lists, so rules with several include
    alternatives, a compound exclude or a change inside the month give `unsupported filter`, never a different figure.
  - The node's partner set is the territory's primary members on the month's last day (today for a running month): a
    partner who moved during the month counts where he is at month end, with the whole month. The department, head and
    manager lines of the composed chain share one set and one figure; a line outside the chain has none (`no customer set`).
  - Per month a row has the figure and `base`, the members that day (the fact total base; coverage = figure / base is
    shown beside the frozen base). `fact` of the line is the latest started month, `months` is the series; counts are
    never summed across months, levels or children, and plans with several months show every month.
  - Calls: months with the same members share one set, sets are packed into calls under 50,000 ids, calls of one read
    share the call budget of the fact read and go one by one (about 3-5 s each); no call per partner. An exhausted
    budget or a too large answer is `fact request too large`.
  - Null with a translated reason, never a partial count: the viewer's scope hides any member of the node
    (`customers hidden`); analytics unknown, failed or unconfigured (`analytics unavailable`); no month started
    (`period not started`); **product ranges**: a territory that has product range rows inside the plan period (the
    primary one loses the range, the product one counts only it) is `product range not counted`, because the call has
    one customer set and no per-customer product list, so neither the range nor the remainder can be said; product
    territories give the same reason.
- **Split of the fact (stage 4)**: the plan card can split the fact of one count line, KPI and month by brand,
  product category or counterparty manager (`salesPlanCountSplit`, same permission and scope as `salesPlanFact`; a
  viewer who cannot see the line gets nothing). It shows the fact only: the same partners, KPI filters, threshold, id
  limit and failure rules as the count fact (the split is one more call of the same read, restricted to the month), one
  row per value sorted by partners, a partner without a brand, category or manager as an unnamed row the portal labels.
  A KPI that already restricts the dimension splits inside its filter. A partner can be active in several values, so
  rows are never added up and nothing is planned per value; the plan stays on the total. Any failure is a reason with
  no rows, never partial rows. The split is of the plan's partner set like the count fact itself (every line of the
  chain shows the same number), so the line only decides whether the viewer may see it. Manager names are shown for any
  manager linked to a visible customer, as on the customer card.
- **Approval** (Work contract 5.2.0): a part anchored on a count line sends one total `active-partners`, an integer
  string of at most nine digits (the currency does not apply). A cancellation sends it only when the version has exactly
  one count top line and omits it otherwise; counts are never summed, and money and count totals may mix.

### Allocation rules

- Every parent line shows its amount, the sum of its children and the **unallocated remainder** (negative = over
  allocated). Additive measures only; ratios (margin) are recomputed from their parts, never summed.
- The same holds at every level: the target of a department is split between its sub-departments and heads, the target of a head between its managers, then customers and brands; the remainder is shown at each level.
- Under- or over-allocation is allowed only where the approval rule says so; it is always shown.
- A line the owner proposed differently from the target keeps both values; the gap is data.

### Allocation and stored reserve (#471 P4.3, ADR-004)

A person who answers for a line distributes it to its children (the heads of a department, the managers of a head, the partners
of a manager) with the allocation dialog of the plan tree; additive measures of a draft version only.

- **Methods.** `weights` (relative integers typed per child), `even`, `history` (each child's fact over a chosen past period, both days
  included, on the orders or the sales basis), `seasonality` (the history method on the same dates one year earlier than the plan period,
  29 February falls back to 28) and `manual` (amounts typed; what is left stays undistributed). A child without a weight counts zero; when every
  figure is zero the request is refused (`NO_BASIS`). A child whose fact is unavailable refuses the whole read (`HISTORY_UNAVAILABLE` with the
  reason, never a partial split); a filtered KPI whose frozen sets do not cover the history period has no history.
- **Rounding.** Fixed and deterministic: largest remainder over the amount less the reserve, ties by child line id; computed methods always
  add up to the line exactly.
- **Dry run.** `previewSalesPlanAllocation` computes and writes nothing; `allocateSalesPlanLine` recomputes the same request, then under the
  plan lock checks the line amount and the child set are those it computed on (`ALLOCATION_STALE` otherwise) and writes target and amount of the
  children together with the method row. The analytics read happens before the lock is taken.
- **Reserve.** `sales_plan_allocation` (one row per parent line: method, history base and period, `reserveAmount`) keeps the reserve out of the children;
  the line remainder is amount less children less reserve. A reserve exists only when the plan's planning model has `reserveAllowed` (owner
  rule; the system model has it, a new model does not; `setPlanningModelReserveAllowed`). A revision copies the rows onto the new lines. A full
  resave of the lines and a composition refresh keep the row of every line that is still there (same chain of kind, subject and metric).
- **Total required (session decision, open to the owner's correction).** A part is refused (`The part has no total`) while its own line has no amount above zero in any KPI; the partner split stays optional, the remainder is kept as a reserve.
- **Approval block.** Submitting a part (and so the whole-plan submit) is refused with `PLAN_UNRECONCILED` while a line of the part has children and
  amount differs from children plus reserve, over or under, or has a reserve the model does not allow. Counts and non-additive measures are exempt.
  Whoever submits is the line owner; nobody approves their own part here, the approval itself stays with the external approval service.

## Partner lines (#471 P4.1, ADR-004)

A plan line of the lowest level is a **partner line** (`kind` `partner`, `subjectId` = the partner `uuid`); there is no counterparty line.
Nothing is converted at run time: the migration `1791806500000` turned every stored customer line into the line of the partner its
counterparty is linked to now (lines of two counterparties of one partner under one parent are added), rewrote `snapshot.members` and the count
unit to partners, and keyed `sales_plan_version_range` by `partnerUuid`. It fails, naming the counterparties, when one has no open partner link.

- **Unit of a fact.** Analytics knows counterparties, so a fact read counts units: one counterparty on the days it is linked to one partner
  (`partner_counterparty`, dated). The figure of a partner line is the sum of its units; a counterparty that moved from one partner to another
  inside the period counts for the former one up to the move day and for the new one from it, even when both are lines of one plan.
  A primary territory plan also cuts the units to the days the partner was a member of the territory (`partner_territory_member`).
  Plans without a territory count the link days alone. The cuts, ranges and slices use the unit as their key; the analytics contract is unchanged.
- **Count KPI.** The set of a node is its partners on the counted day, one analytics set per partner holding the counterparties linked that day;
  a partner is active when its set has an active unit and counts once. The base is the number of partners that day, a partner without a live
  counterparty included. A delivery-point KPI counts the points of the counterparties of the partners.
- **Frozen ranges.** `sales_plan_version_range` holds one row per partner, product and product territory (the ranges of its counterparties merged).
- **Access.** A partner is named, picked and written into a line only inside the caller's partner scope (account owner and reporting subtree, or the
  whole company); outside it the line shows no name and the list filters cannot match it. The plan tree itself still follows the reporting hierarchy of the lines.
- **Hidden partners.** A partner is visible to a limited scope only through its `responsibleAdministratorId`, so a partner without a
  responsible administrator is visible to the whole-company scope alone. Lines of such a partner (and of any partner outside the caller's scope)
  are never dropped from the partners tab, the plan totals and the coverage lists: the row stays, without name, number or id, and the lists answer
  `hiddenPartners` (rows of the whole filtered list the caller may not read by name; the coverage summary has it too). The portal shows
  "Partners outside your access: N" on the partners tab, the totals page and the coverage list, and a card on the coverage page. Amounts and
  counts keep including them; the fix for a partner nobody limited sees is to give it a responsible administrator (partner card).
- **Totals and coverage.** The consolidated total (`partnerPlanTotals*`) and the plan coverage pages are per partner.
- **Approval contracts.** `composition.customerCount` of a cancellation is the number of partner lines; no contract field changed.

## Territory plans (#433)

A plan can belong to one territory (`docs/territories.md`): `createSalesPlan(territoryId)`. A territory never gets a second live plan over a day
that another one covers (owner, 2026-12-05), a yearly and a monthly plan included. Live: a version is draft, submitted or approved, or the latest one
is returned; a plan whose latest version is withdrawn, rejected or cancelled and that has no approved version blocks nothing. The refusal
`SALES_PLAN_PERIOD_OVERLAP` names the other plan (number and period; its id only when the caller may open it) and the portal links to it to make a
revision. Reviving such a closed plan by a revision runs the same check; live plans that overlapped before the rule stay readable and revisable.
Creation and revival check under the lock `sales-territory-period:<territoryId>`, taken before the territory locks. The department index applies to
plans without a territory, which have no overlap rule. Primary and product territory plans are revised the same way. The department comes from the territory
(a different `departmentErpId` is refused), the segment is the territory segment.

**Model.** The department head creates the territories and the plan of each territory. The head of the territory (`Territory.headAdministratorId`, chosen at
creation, the creator by default) is the plan owner and author and the head line of the tree. The tree of a territory plan is the documented one: department,
then the head, then the manager (the assignee), then partners (the members); every other rule of the tree is unchanged. The fact is counted by the territory
members: a partner line reads its own figure, the manager line is the sum of its partner lines, the head line the sum of its managers, the department the sum
of its heads; the assignee's turnover outside the members is shown separately (`SalesPlanFactRow.outsideFact`). The fact is split by membership days and product range, see "Fact and plan against fact".

- **Lines are created with the plan**, per frozen KPI, all at zero: the department line, the head line (the ERP user id of the territory head), the manager line of the assignee on the **period start**, or on today when the period has already started (the rule a revision uses)
  (`subjectId` = the assignee's ERP user id), and one partner line per member on that date (`subjectId` = the partner uuid).
- **Snapshot** (`territory {id, name, channel}`, `head {administratorId, erpId}`, `assignee {administratorId, erpId} | null`, `members` as partner uuids, `composedOn`) is stored with the KPIs; the
  members count against the 50,000-id limit of the snapshot together with the slice sets, and members times KPIs may not exceed the line ceiling. The composition is
  read under the territory locks (`docs/territories.md`).
- **A head without an ERP user id**: no head, manager or partner lines; warning `HEAD_WITHOUT_ERP_ID`.
- **No assignee** on the date, or an assignee without an ERP user id: no manager line and no partner lines are created (the head line stays); the plan carries the warning
  `NO_ASSIGNEE` or `ASSIGNEE_WITHOUT_ERP_ID` (`SalesPlan.warnings`, translated by the client).
- **Nothing follows the territory by itself.** A member or assignee change in mid-period does not touch an existing plan. A **revision** re-takes the composition on
  the later of the period start and today (members: everyone who was one on some day from the period start to it): the head line moves to the new head and the manager line to the new assignee, each keeping its amount, members that stay keep their amounts, new members start at zero, members that left before the period started
  are removed with their lines; lines the owner added elsewhere stay. A revision taken while nobody is assigned (or the assignee has no ERP user id), or while the head has no ERP user id,
  drops the manager and partner lines (all of them when the head has no ERP id) with their amounts from the new version; the previous version keeps them.
- **Frozen composition (decision of 2026-12-04).** A version freezes its partners (`snapshot.members`) and their product ranges: `sales_plan_version_range`
  (partner uuid, product ERP id, product territory, dates; the days of a partner are those of its counterparties by their dated link) and the rules behind them (`sales_plan_version_rule`), filled set-based when the version is composed
  (creation, revision, refresh) under the territory segment lock. These rows are the composition the version was approved with (tabs, submit check,
  rule conditions); the fact is cut by the range history instead (owner, 2026-12-05, "Fact by membership days").
- **Check at the first part submit.** Under the plan lock and then the segment lock (territory writers never take the plan lock) the composition of `composedOn`
  is read again: head, assignee, members, and the days of the period each (partner, product, product territory) range covers. A difference refuses the submit with
  `COMPOSITION_CHANGED`; later parts of the same version are not checked. A member who joins after `composedOn` is a mid-period change and waits for a revision;
  a change made on the day of `composedOn` or inside the range days of the period is seen by this check.
- **Refresh.** `refreshSalesPlanComposition(versionId)` (`EditSalesPlans`, plan owner) retakes the composition of a draft like a revision does; once a part exists it
  is refused with `COMPOSITION_LOCKED` (withdraw the draft, then revise).
  When lines with entered figures would leave, nothing changes and `COMPOSITION_DROPS_LINES` lists them; the same call with the returned
  confirmation as `confirmDrop` accepts exactly that loss. Partner lines kept outside the members are frozen with their ranges too.
  A territory plan refuses new partner lines outside the frozen members (`PARTNER_OUTSIDE_COMPOSITION`).
- **A partner once per KPI.** A territory plan holds a partner on one line of a KPI, whichever manager line it hangs under, because
  the head and department facts add partner lines up. `saveSalesPlanLines` refuses a tree with a repeat, and adding a line under a line refuses a
  partner the plan keeps already (`PARTNER_REPEATED`); a move removes and adds in one call. A revision or refresh adds no member line for a
  partner that stays on another line. Repeats stored before the rule are carried over and their lines stay editable; removing the extra line clears
  one (a whole-tree save must leave it out). Until then their turnover counts twice above them. Non-territory plans have no such rule.
- **Backfill (best effort).** Territory versions that were `draft`, `submitted` or `approved` at the migration got ranges and rules from the live data of that moment,
  for the snapshot members and the partner lines; what the ranges were when they were approved cannot be restored. Versions in other statuses have no frozen rows; their composition tabs show no pairs.
- **Access.** Creating and revising a territory plan is gated by the plan access (department scope, plan visibility), never by the caller's territory visibility: the composition is read
  without the territory scope, so a reviser who does not see the territory (for example the plan owner) still gets the same composition as the head.
- The territory plan list is `salesPlans` filtered by `territoryId`; the territory card has a Plan tab with it.

Territories (the unit a plan is set on, with dated members and an assignee): `docs/territories.md`.

Territory changes count from the day they are made, running periods included (`docs/territories.md`, "Effective dates").
An approved version keeps its frozen composition and amounts. An approved transfer whose day falls inside or before a plan
period raises `plan.review` until a revision verifies the composition after the decision. The fact follows the move day
by day ("Fact by membership days").

### Composition tabs

A territory plan card has the tabs Plan lines, Partners and Products (`?tab=`), reading the frozen composition of the opened revision
with server paging, sort and the list filter engine. Partners (`salesPlanFrozenPartners`, one metric) are the partners of the visible
partner lines; readers of the whole plan also see every frozen member without a line. Products (`salesPlanFrozenPairs`) are the frozen
(partner, product) pairs of those partners: the range of a product plan, or what a primary plan gave to product territories (the
remainder is not listed). A customer outside the caller's counterparty visibility stays unnamed and cannot be matched by name. The fact of
a partners page is read with `salesPlanLineFacts` (see "Fact and plan against fact").

## Consolidated total per partner (#446)

A read-only figure: approved primary territory plans plus approved product territory plans of one partner. Nothing is
stored, split or approved, and no plan changes. Page **Planning > Plan totals** (`/planning/partner-totals`) and the
column "Partner total" on the partners tab of a territory plan (over the plan period and basis). API:
`partnerPlanTotalLevel`, `partnerPlanTotals`, `partnerPlanTotalsFor` (at most 200 partners), rights
`ReadTerritories` and `ReadSalesPlans`.

- **What is added.** Partner lines of the effective approved version of territory plans, for one KPI and one basis.
  "Same KPI definition" is the current unit, fact source and slice sets of the KPI; a plan frozen with others is shown
  as `otherDefinition` and not added (a rename changes nothing). Plan lines carry no currency: all amounts are minor
  units of the portal currency. Ratio (non-additive) KPIs are refused. Plans without a territory are not part of it.
- **Periods.** Plans lying inside the selected period are summed. A plan covering more than the period (`longer`) or
  overlapping it partly (`partial`) is never spread or added. Overlapping inside plans of one slot (primary
  territories: the segment; a product territory: itself) are taken from the longest, then the earliest, then the oldest:
  a plan is `overlap` only when it overlaps one already counted, not one that was itself left out. The slot stays per
  segment on purpose: with one primary territory per partner it shows only for history before the 2027-01-01 data step.
- **Marks.** A draft or submitted plan without an approved version is shown without its amount. A partner with a
  visible primary or product territory (member in the period, or a plan line) and no added plan there is marked, and
  months with a day no added plan covers are listed.
- **Visibility.** The territory scope by the reporting hierarchy: only parts of territories the caller sees are shown
  and added, and overlaps are judged among them. A partner with anything in another territory carries only the mark
  `otherTerritory`: no amount, name or plan state of it leaves the server.
- **Partner names.** The totals name and search a partner (by name or number) only inside the caller's partner scope: the
  effective account owner in the caller's reporting subtree, or the whole company (`SalesPlanPartnerAccessService`, as on
  the composition tabs of a plan). Any other partner stays in the list and in the sums without a name and is counted in
  `hiddenPartners`; on those tabs such a partner also gets no total.
- **Hierarchy levels.** A partner sits on one person: the plan manager (else the current assignee, else the territory
  head) of its first visible part, the primary one first, taken inside the caller's team. A level sums the partners of
  the person and everybody below, so nothing is counted twice, also with several heads.
- **Reads.** One SQL aggregate grouped by person for the levels, one server page for the partners; more than 5,000
  people is an error, never a partial sum.
- **Not built: plan against fact** for the total. The fact reads are per plan version and its frozen members and ranges;
  a consolidated fact would need new analytics calls per plan and period, so it is left out.

### Company plan against the departments (information only)

Owner decision 2026-12-30: heads may approve a smaller or a larger plan for the team on their own level; the levels are
agreed by people, so a gap never blocks an approval. The totals page shows, for a month, the approved company plan
against the approved plans of the departments (query `salesPlanCompanyGap(month)`): per additive KPI the company
amount, the sum of the counted department plans, the gap (positive: not distributed yet, negative: surplus) and one row
per department plan with its state. A plan counts when its approved version is current, it covers exactly the month and
has the company plan's basis; every other plan is listed with its reason (`notApproved`, `otherPeriod`, `otherBasis`)
and never added. The department line of a territory plan counts like a department plan; if both exist for one
department both are listed and added.

- **Access.** Only the company-wide plan scope reads it (the scope that reads company plans); every other caller,
  heads, managers and marketers included, is refused with a forbidden error and the page shows no panel.
- **Assigned to heads.** The company plan also carries the part of its target given to the head of each territory per KPI
  (`sales_plan_company_assignment`, see `docs/sales-planning-company-plan.md`). The gap rows add `assignedToHeads` and
  `notAssigned` per KPI (company amount less the assignments of the approved company plan of the month); like the rest
  they are information and never block.
- **Head view.** How much of a head's own line is distributed and how much remains is already the per-line
  `allocated` and `remainder` of the plan card, limited to the lines the caller sees by the reporting hierarchy.

## Parts

Approval goes level by level, each through the common approvals service (`docs/external-approvals.md`); no sign-off step lives in mivend.
A **part** is the unit one person submits: the anchor line (a `manager`, `head` or `department` line) and everything below it.

- The owner of the anchor submits it: a manager the own manager line, a head the own head line, the plan owner or the director the
  top department line (the department package), the head of a sub-department the own department line. A manager cannot submit a head package.
  A plan owner who also holds a head or manager line (the head of a territory plan, also when assigned to the territory) submits those
  parts too. Nobody submits another person's line; when the approver is the initiator, the approvals service approves by itself.
- **Order:** a part goes up only when every part below it that has content is approved. Content means the line has lines below it;
  a manager with no customers does not hold the head up. A part with nothing below its line cannot be submitted. A part that is already
  submitted is a no-op (one request), one already approved is refused.
- **Statuses** (the row is created at the first submit, before it a part is an implicit draft): `submitted` -> `approved`, `returned`,
  `rejected` (all moved only by the service's results; a request the service ends as `cancelled` returns the part to its author with the comment "cancelled by the approvals service"); a returned or rejected part is edited and submitted again as the next
  `revision`. A result for another revision, or for a part that is not waiting, is ignored.
- **Locks:** the anchor line and everything below it cannot be edited (amounts, proposals, new or removed lines) while the part is
  submitted or approved; a returned part unlocks its lines, but the approved parts inside it stay locked. A whole-plan save and a withdrawal of
  the draft are refused once parts exist or are under approval.
- **Number:** `<plan number>-<NN of the plan revision>-<ordinal of the part in the revision, two digits or more>`, digits and dashes only (docs/identifiers.md:
  documents of a document are `<number>-NN`); the part keeps its number across revisions, the revision is `documentVersion`.
- **Plan version:** it stays a draft while parts go up; when every top line has an approved department part it becomes approved at once
  and supersedes the previous approved version. `submitSalesPlanVersion` submits the department package of every top line the caller owns that is not approved yet.
  The version stays a draft meanwhile: the plan card shows the parts' statuses and offers no submit when every top part is sent or approved.
- **One metric tree per part:** a part is anchored on one line, so a department with two metrics (two top lines) needs two approvals, one per metric tree, and the plan version is approved only when both department parts are.
- GraphQL: `salesPlanParts(versionId)` (visible parts, with `canSubmit` and `blockedReason`), `submitSalesPlanPart(anchorLineId)`;
  submitting needs `SubmitSalesPlans`, which managers now have too.

## Lifecycle

| Status | Meaning | Next |
| --- | --- | --- |
| `draft` | Editable within the editor's scope. | `submitted` |
| `submitted` | Sent to the approvals service, frozen. | `approved`, `returned`, `rejected`, `cancelled` |
| `returned` | Sent back with comments. | a new `draft` revision |
| `approved` | Immutable; the one effective version of the plan. | `superseded` by a newer approved version, `cancelled` by an approved cancellation |
| `rejected`, `cancelled`, `superseded` | Closed. | none |

- A revision is a new draft copied from the latest version, whatever closed it (approved, returned, rejected or withdrawn),
  so a period is never left without a plan; only revising an approved version needs a justification. A user may withdraw
  a draft; a submitted version is closed only by a decision of the approvals service.
- An approved version never changes. A revision needs a justification and approval again; the previous approved version
  stays effective until the new one is approved. Exactly one approved effective version exists per plan.
- The submit snapshot keeps `baseline` empty: the fact of the previous period is read live from the analytics service and is not frozen yet, so a revision compares plan with plan, not with a stored fact.
- A result for a version that is no longer `submitted`, or for an older `entityVersion`, is ignored and logged.
- If the approvals service is unreachable the version stays `submitted` and the request waits in the outbox; a plan is a delay,
  never an error for the user.
- Every change of a target, a transition and an approval is audited (change journal).

## Cancelling an approved plan (#446)

The plan owner or the company-wide scope with `SubmitSalesPlans` asks to cancel the effective version, with a reason
(1..2000). A plan whose `periodEnd` is past (a past plan, cancelled only deliberately, e.g. to redo a test month) is cancelled
by the company-wide scope alone (the general director, superadmin): no new right, the same request and the same approvals
route (an initiator who is the approver is approved by the service itself). Anyone else gets `canCancel=false` with
`blockedReason` `PLAN_CANCEL_ENDED_DIRECTOR_ONLY` (disabled control with the reason, ru+en), and the mutation refuses with that
code; `periodEnded` tells the card to warn in the confirm dialog. Cancelling closes only the plan: it frees its month
(`closed`, `plan-closed-state.ts`), no fact or plan-fact row is rewritten (facts are read from orders and analytics, never stored
in the plan), and readers skip a plan without an effective version, so its past figures leave the totals and the company gap. The version stays effective until the approvals service approves it
(`docs/external-approvals.md`, "Sales plan cancellation"). Approved: the version becomes `cancelled`, the plan has no
effective version, and `reviseSalesPlan` makes the new draft (the only way to redo a plan; no justification is needed).
A cancellation and an open revision never live together, both checked under the plan lock: asking while a version is
`draft` or `submitted` is refused (`PLAN_CANCEL_OPEN_REVISION`: withdraw the draft or wait for the decision), and
`reviseSalesPlan` is refused while a cancellation waits (`PLAN_REVISE_CANCELLATION_PENDING`). An approval that still
finds an open version (data older than the rule) or another effective version is not applied: the request is `stale`,
the plan stays active, and the card says so until a later version is approved.
GraphQL: `salesPlanCancellationState(planId)` (`canCancel`, `blockedReason`), `requestSalesPlanCancellation(planId, reason)`;
`SalesPlan.canRevise` tells
whether a new revision may be started. The reason and the comment are shown to readers of the whole plan only.

## Access

Rights `ReadSalesPlans`, `EditSalesPlans` and `SubmitSalesPlans` (docs/access-control.md) gate the admin API; the `salesPlan`
scope and the plan tree decide the rest. The model is a classic hierarchy: everyone answers for the own part and sees
only the own line and everything below it. Nothing above the own line is shown, not even as a total.

The caller is tied to a line by the administrator's ERP id (`customFields.erpId`, the ERP user): a `head` or `manager`
line carries it as `subjectId`. The axis is the reporting hierarchy (`employee-manager` stream, any depth, whatever department or
branch; `ReportingHierarchyService.team`), never the department: the `department` scope level means "the caller's reporting team".
A person sees and sets the lines of the team (the caller and every subordinate) and what is below them, even in a plan of another
department where the caller has no line of the own; a peer who is not a subordinate is not visible. A sub-department line is the
caller's when every person planned under it is in the caller's team and one of them is the caller. The department of a plan
is a label (grouping, filters, one plan per department and period), not a gate.

| Who | Sees | Changes amounts of | Proposes / adds lines under | Plan as a whole |
| --- | --- | --- | --- | --- |
| Manager (`own`) | own manager line and its partners | partner lines below the own line | own line and below | none; creates no plan |
| Head of a group (team scope, own `head` line) | own head line and everything below, not a peer head, not the department | manager lines below the own head line, the lines of every subordinate of the team in any plan, and what is below them | own head line, team lines and below | none |
| Head of a sub-department (team scope) | the sub-department line whose people are all in the own team, and below | everything below that line | that line and below | none |
| Plan owner (team scope) | the whole plan | every line, the top line included | every line | save, revise, withdraw, submit |
| Head of the plan owner (any depth above) | the whole plan | the lines of the own team only | team lines and below | none |
| General director (`all`), superadmin | every plan | every line | every line | everything; may name another owner |

Limits by design: a head cannot give the first manager to a sub-department line that has nobody under it yet (the department is only a
label, so the line is nobody's before a person is planned there); the plan owner or the company-wide scope fills it. Partner names
under a subordinate of another branch are readable, because a partner of the reporting team is visible read-only across branches (#467); a partner
without an assigned manager of the team stays masked by the branch scope. A team and a department list
are bounded at 5000 people; a larger team fails closed with a query-too-large error.

- Proposals (`proposalAmount`): a person proposes on the own line and below. The plan owner proposes only on the own lines (not on a
  line they merely set from above); the general director (`all`) may propose on any line.
- A target is set from above: the own line's target is never changed by its holder, only proposed on (`proposalAmount`).
- The list, the plan card and the status counts follow the latest revision: a plan is listed when the caller or someone of the caller's team owns it, or
  the latest revision has a line of the caller or of the team; a revision made without the person drops it from
  their list. A revision list shows a person only the revisions that carry a line of their own (readers of the whole plan see all),
  and lines, diff and fact follow the revision that is read. For anyone else everything answers as if the plan did not exist.
- The justification of a revision and the plan owner (`ownerName`, `ownerAdministratorId`) are shown only to readers of the whole plan (owner, the head of the owner, general director); a manager or a head sees `null`. The department name stays visible: it is the context the person is planning in, like the period, not a figure or a person they have no line with.
- `salesPlanCapabilities { canCreate }` tells the registry whether to offer the create button: true for a head with a reporting team, the general director and a superadmin who hold `EditSalesPlans`, false for a manager; it reads the right and the scope only.
- Allocation sums, the remainder, the fact and the revision diff are computed over the visible lines only.
- Creating a plan: a head for the departments of the own reporting team (the own one and the departments of the subordinates;
  taken from the caller when not named; a territory plan needs the territory head to be in the team), the general director for any; a manager none. The creator owns the plan (only the general director may name another owner).
  A department that already has a plan for the period is refused with a clear error. `salesPlanCreatableDepartments` lists the
  departments of the team the form may offer, with the existing plan of the period.
- Line-level writes (`updateSalesPlanLines`, `proposeSalesPlanLines`, `changeSalesPlanLinesUnder`) check every line against
  the table under the plan lock and validate the whole tree again. `changeSalesPlanLinesUnder` touches only the named lines
  (edit by `lineId`, create with a `key`, remove by id with what is below), so a client with a stale view cannot delete rows
  it did not name. A partner line may be placed only on a partner the caller sees, in every write path, whole-plan save included;
  `salesPlanSubjectOptions` offers exactly those partners (at most 20). `saveSalesPlanLines`, revise, withdraw and submit are for the plan owner and the company-wide scope.

Subjects are ERP ids: a department line carries the department ERP id, a head and a manager line the person's ERP user id,
a partner line the partner uuid (the analytics service is asked for the counterparties of the partner by the dated link, see "Partner lines"),
so the keys serve a later seed from the ERP. Deciding belongs to the approvals service, not to a mivend right.

## Fact and plan against fact

The portal asks the analytics service for the fact of the plan's basis over the plan's slices and period and shows plan,
fact and the expected gap next to each other with the computation time. Nothing is stored back. A fact the service
cannot return yet (gross profit) is shown as unavailable, not as zero.

`salesPlanFact` returns the rows of the top-level lines (or the children of a given line). Manager and partner lines
read their own figure from the analytics service (dimension counterparty manager or customer, for the plan basis); a
department and head lines are the sum of the lines below them (managers, heads); a partner is the lowest level. Amounts of one currency only (the one
with the largest total) are converted to minor units. Which metrics have a fact is data: `sales_plan_metric.factSource`
names the analytics measure and is required on every KPI (old rows with none were switched off). The period is counted in whole days of the
business time zone. A figure is `null`, never zero, when the service does not answer, when the caller lacks
`ReadAnalytics`, and when the answer is limited to the caller's analytics scope and does not contain the key. Only the
caller's visible lines get a row. `gap` is fact minus plan. The plan card adds the attainment (fact over plan, in percent) and, once the last day of the period is past, the word fulfilled (fact at least plan) or not fulfilled; both are read at view time, no verdict is stored (owner, 2026-12-30). In a plan without a territory the portal's fact panel opens a line
down to its partners, a page of lines at a time (`salesPlanLineFacts`); a territory plan has the partners tab.

**Fact by membership days (primary territory plans; owner, 2026-12-05).** A partner line counts only the days of the
plan period on which the partner was a member of the territory, plus the unheld days below: until the move day the sales stay with the former
holder, from it they go to the new one. The days come from the membership history at the time of the read; the frozen
composition, the lines and the amounts do not change. It holds for every version, approved ones included.

- **Unheld days (owner, 2026-12-05).** Days of the plan period on which no primary territory (of any segment) held the
  partner go to the territory that takes the partner next, so a first assignment made mid-period counts from the period
  start. This also covers a gap after a former holder (the former holder keeps its own days) and a gap before a return to
  the same territory. Records of product territories hold nothing; a removed or empty record never
  held anything. Days after which nobody took the partner inside the period count for nobody. Membership records are not
  backdated. Product territory plans have no such rule (open point).
- A partner without a line in the plan of the new holder is outside that plan until a revision. A partner with a line
  and no member day in the period reads zero (a partner line kept outside the members counts only its member days).
- A revision, a refresh and the creation take as members everyone who was a member on some day from the period start to
  the composition day, so the former holder keeps the line of a moved partner and the new holder gets one.
- When every partner of the read was a member for the whole of a month segment, the read is the same as before. Otherwise,
  on the plain path, partners with the same member days share one read of those days (both bases, same measure as the
  whole period); days nobody was a member are not asked. Over lines (product ranges or product rules), the all-lines slice
  and the subtracted range slices of a partner are cut to the same days, so nothing is subtracted outside them.
- The plain analytics calls take one period for the whole request, and only the slices call takes dates per partner. The slices
  measure is another one (order-line amounts; sales as revenue without VAT, services not counted) with 4 sales calls per
  fact read, so a plain-path plan keeps its measure and pays one more call per extra stretch of member days, per KPI and
  month segment. The added reads count toward the 200 plain calls of one fact read; on the sales basis at most 25 added reads,
  summed over all KPIs. Consequence: on the sales basis a plan with many different move or join days (for example two KPIs
  with more than 13 stretches each) shows `fact request too large` for the KPI that passes the limit and those after it;
  a figure shown is always whole. Over lines, member days are slice dates and add no calls unless a partner left and came
  back, which takes one more slice.
- `outsideFact` stays the assignee's whole turnover of the period minus the member-day figures.

**Product ranges follow history (owner, 2026-12-05).** Product territory plans count, and primary plans subtract, the
(customer, product) days the range history holds at the time of the read, approved versions included, not the days frozen
at composition. After a product move the former holder keeps the sales before the move day and the new holder counts them
from it; a product gained today enters the product plan and leaves the primary plan from today, so no sale is counted
twice or lost between the two. Compositions, lines and amounts stay. A customer without a line in a product plan is
outside it although the primary plan already subtracts its range.

**Fact by product range (territory plans).** A territory plan counts a partner line over order (or sale) lines split by
the product ranges of product territories (`docs/territories-product.md`, "Plans and facts"), through the analytics slices
call (`docs/analytics.md`). For a primary territory plan the partner's figure is all its lines minus the lines in the
ranges of its product territories in the same segment; for a product territory plan it is the lines in the territory's own
range. The ranges are those of the history at the read (member periods crossed with range periods, ERP product ids), cut by
each fact segment; they are sent as the frozen rules' conditions while those still give the
saved range, otherwise as ids (`docs/product-selection.md`, "Territory facts"). One slice per partner is sent (the call answers per slice, so a partner line cannot
share a slice with other partners, and partners with identical ranges are not merged).

- **One basis per plan.** When any member has a range in the period, every partner of the plan is read over order lines
  through slices (a partner without a range gets its all-lines slice only), never over the order-header turnover. The
  manager, head and department lines are the sums of the partner figures (no separate manager-dimension call), so the
  product manager gets only the range and the primary manager the rest, and the whole plan has one definition. Because the
  manager's whole turnover is not available over lines, `outsideFact` is empty (`null`) for such a plan.
- A primary plan whose members have no range inside the period takes the plain path with no extra call: the result is the same.
  A product plan is always read over lines; without a range day it counts nothing.
- **Limits of one fact read.** All slice calls of one `salesPlanFact` read (all KPIs, months and levels) share one counter
  of 25 calls; past it every figure answers `fact request too large`, never a part. The viewer's visible partners are read
  once per fact read.
- The KPI's brand, product category, customer group and organization filters go into every slice (brands and categories
  in the product condition together with the range products, customer groups beside the customer id; the service expands
  category and group subtrees, as in the plain fact). A category or group filter whose members resolve to nothing gives
  no figure, never an unfiltered one; more than 1000 groups answers `fact request too large`.
- Basis `sales` is read through the same slices over sale lines (`docs/analytics.md`): the figure is revenue without VAT,
  net of returns, services not counted, and the row says so (`linesWithoutVat`). It therefore differs by definition from
  the unsplit sales fact (document amounts). Range-change suggestions stay on the orders basis.
- A viewer limited to some partners gets no figure for a partner the analytics scope hides (never zero).
- Not built: the plans themselves are not split by range (a plan amount stays one per member line); only the fact is.
- A split territory plan (primary plus product territories) on the sales basis has plan, fact and gap; the e2e spec `manager/territories/split-sales-fact` checks it against sale lines seeded in the analytics test double (`docs/e2e-testing.md`, group `manager-territories`).

**Range changes and the plan revision (#457).** When a product territory gains (customer, product) pairs it did not hold,
the slice refresh records a `territory_range_change` (uuid, product territory, segment, effective date, pairs). The plan of a
primary territory lists the changes recorded since the plan was made, effective by the period end, that still hold pairs of its members, minus the ones a
covering revision acknowledged and the dismissed ones (`salesPlanRangeChanges(planId)`).

- **Acknowledgement.** Submitting the department part of a territory plan needs every listed change in
  `acknowledgedRangeChanges` (`submitSalesPlanVersion`, `submitSalesPlanPart`); otherwise `RANGE_CHANGES_NOT_ACKNOWLEDGED` with the
  missing uuids. The check and the stored uuids (`sales_plan_version.acknowledgedRangeChanges`) run under the plan lock; a
  draft, submitted, approved or superseded revision covers its uuids, a withdrawn or rejected one does not, so nothing is listed again after a covering revision.
- **Does not affect the plan.** Instead of revising, whoever may submit a revision of the whole plan (`SubmitSalesPlans`,
  an ERP user id, every top line owned: the plan owner or the company-wide scope) dismisses one change with a mandatory
  comment (`dismissSalesPlanRangeChange(planId, changeUuid, comment)`, `canDismiss` on the list). It is stored per plan and
  change (`sales_plan_range_dismissal`: who, when, comment, and in `change` what was shown then, backfilled from the range change for
  rows older than the column; journaled), cannot be undone, and the change leaves the card,
  the submit requirement, the fact mark and the Work task. It runs under the plan lock: a repeat keeps the first comment,
  and after a submit that covered the change it answers `RANGE_CHANGE_NOT_PENDING`.
- **Territory transfers.** An approved transfer that reaches into the period of a plan with an approved version (source or
  target territory) is listed on the card (`salesPlanTransferChanges`) until a revision whose first part went up after the
  decision verifies it, or this plan dismisses it with the same mutation, rules and table (`changeUuid` is the transfer
  uuid). The other territory's plan answers on its own. A transfer is not a submit requirement and puts no mark on the fact;
  composition and fact are cut by membership days whatever was answered.
- **Answered list.** `salesPlanDismissedChanges(planId)` shows every reader of the plan what was dismissed (range changes
  and transfers, as they read at that moment), by whom, when and the comment, newest first; past 1000 rows it is refused.
- **Suggested number.** `salesPlanRangeSuggestions(versionId)`, draft only: for each partner line of an affected partner, the
  line amount times the share left after the moved range in the partner's fact of the last three months (two bounded slice
  reads on one `SliceCallBudget`, product mode and primary mode). KPIs with slice filters, a non-orders basis, a fact the caller cannot read or a
  viewer-limited answer give no suggestion, never an error. Nothing is saved; the form applies it as an ordinary amount edit.
- **Who sees what.** The list names the product territory to every reader of the plan, whether or not the reader sees that territory. At most 500 uncovered changes are listed; beyond that the card and the submit are refused with `TOO_MANY_RANGE_CHANGES` (translated in the portal) instead of a partial list. A change reads back only the pairs it gained (customer and product ids stored on the record), never later slices of the territory. The read joins the stored customer ids and product ids as a cross product, so one refresh that gains (C1, A) and (C2, B) may also count (C1, B) or (C2, A) when the territory already held them; this is rare and far smaller than reading all pairs.
- **Mark.** The top-level `salesPlanFact` rows of such a plan carry `rangeChangedOn` (earliest uncovered effective date) until a revision covers it or it is dismissed; informational, blocks nothing.
- The plan owner also gets a Work task `plan.review` for each uncovered change; it closes when a revision covers the change or it is dismissed (`docs/external-approvals.md`, "Plan review task").

## Gross profit fact (#459)

Fact source `gross-profit` reads `GrossProfitService/GetGrossProfit` (contract v0.17.0, `GrossProfitAnalyticsService`):
revenue without VAT minus the cost of the sold lines, net of returns, services not counted.
Since analytics v0.29.0 the figure is already net of the retro bonus (never subtracted again here), so plan fact and the special-terms margin growth are net of it.

- **Sales basis only.** A plan on the orders basis shows no fact (`unavailableReason` = `sales basis only`), never zero.
- **Coverage.** Every figure carries `coverage` (`linesTotal`, `linesWithCost`, `linesEstimated`) and the portal shows it
  next to the figure. The figure covers only lines with a cost; lines without one are never counted as zero cost. When
  lines exist and none has a cost the line has no fact (`no cost`). Coverage of a territory manager line adds its partners.
- **Currency.** A row outside the management currency comes back without cost and profit; the read then has no figure
  (`other currency`).
- **Level.** The call reads per customer (dimension `COUNTERPARTY`), cut to the viewer's visible customers. Customer lines,
  and manager lines of a territory plan (the sum of the member partners), have a figure; manager, department and head lines of
  a plan without a territory have none (`manager level unavailable`): the call's manager dimension is the responsible person
  of the document, not the partner's manager.
- **Scope.** Brand, product category, customer group and organization sets, and product sets (id lists, property conditions) go
  to the call as request filters; membership days cut the period like for turnover. A selection that does not fit one
  condition (several includes that are not product-id lists, a list the KPI and the selection both set, an exclude with
  several lists or a property) gives no fact (`unsupported filter`), never a wider request. Territory plans with product
  ranges have no gross profit fact yet (the call has no per-customer product windows).
- **Company line.** The fact is the sum of the gross profit facts (top line, minor units, sales basis only) of the approved primary
  active territory plans of the same month, read by the territory reader above, one plan per territory (a live approved plan wins
  over closed ones). A territory without an approved plan gives the whole line `territory without plan`, never a partial sum or
  zero; a territory that cannot be read (for example product ranges, `unsupported filter`) gives its own reason. Territories
  share one call counter; over 500 territories the answer is `fact request too large`.
- **Budget.** One call per partner part (1000 partners or product ids per call), membership window, selection period
  and 12-month part; calls share the sales budget of a fact read (4); over it the answer is `fact request too large`.

## Stages

| # | Stage | Result |
| --- | --- | --- |
| 1 | Skeleton | Done (1.1.63): plan, version, line model, allocation arithmetic with remainder, statuses and transitions, numbering, audit. |
| 2 | Editor | Done: scoped admin API and rights, manager portal registry and editor, revision compare. |
| 3 | Fact | Done for turnover: plan against fact from the analytics service for both bases. |
| 4 | Approval | Done: every level submits its own part and the result is applied; an approved plan is cancelled through the service (docs/external-approvals.md). |
| 5 | Bottom-up | Done: managers propose amounts on the own lines; the gap to the target is shown. |
| 6 | Gross profit | Waits for the analytics service to fix the cost per sold line; the metric exists, its fact is unavailable. |
| 7 | ERP plans | Waits for the Integration Service to export the sales-plan register; nothing is invented on this side. |
| 8 | Forecast, potential, opportunities, KPI | Later, after the data is reliable. |

Related: the manager card has placeholders for plan against fact and sales by key brand (#382); they are filled from
stage 3.

## Open questions

- Definition of "active", "new" and "lost" customer and the rules for attributing a customer when the manager changes.
- Which fact basis is the default for a plan; how returns not linked to an order are counted in `sales`.
- Planning periods, approval deadlines and the rule for closing a period.
- Approval routes are configured in the approvals service.
- Whether the customer dimension is mandatory or each department head decides the detail of his or her plan.

## KPI definition fields (performance stage)

A KPI definition also holds `timeSemantics` (`business_date`), `attributionPolicy` (`primary_owner_by_date`) and
`supportedDimensions` (`partner`, `territory`, `manager`). They name how the fact is read today; an edit without them
keeps the current values, an unknown value is refused, and every edit bumps `definitionVersion`. Design note:
`docs/sales-planning-performance.md`.
