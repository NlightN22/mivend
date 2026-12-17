# Distribution plan (#471 P4.5, ADR-004)

A plan of the `distribution` planning model: month x territory x brand, where the planned quantity is a number of partners
(how many partners of the territory buy the brand in the month). It is built on the planning model registry
(`docs/sales-planning.md`, "Planning model") and reuses the plan, version, line, plan lock and revision machinery of the
department plan; it follows the pattern of the company plan (`docs/sales-planning-company-plan.md`) without depending on it.
Backend only; the manager screen is not built (`docs/architecture/spm/adr-003-006-ui-gap.md`, row P15).

## Shape

- Seeded system model `system-distribution` (kind `distribution`, granularity `month`, composition policy FIXED, no reserve; dimensions month,
  territory and brand required). Created by migration `1791811400000-distribution-plan` and by the bootstrap of synchronize contours. A model
  made by `createPlanningModel` with kind `distribution` works the same way.
- **Month**: a plan covers exactly one calendar month; one plan per model and month (`IDX_sales_plan_company_period`, shared with the company plan: unique on
  model and period where the department is null; a second one, even a concurrent one, is refused with `The model already has a plan for this month`).
- **Line**: kind `distribution`, a top line and a leaf. `subjectId` is `<territory id>:<brand ERP id>` (split at the first colon);
  `metric` is a count KPI. One line per (version, territory, brand, KPI): the tree check plus the unique index `IDX_sales_plan_line_distribution`.
  The amount is a whole number of partners from 0 to 999 999 999, the target equals it.
- **Territory**: must exist, be `active` and `primary` (a count reads the primary members). The row is share-locked in the creating
  transaction, so a deactivation cannot slip in before the plan commits. Typed message `Unknown or inactive territory N`.
- **Brand**: the active manufacturer with that `externalId` (the same master the slice sets use). Typed message `Unknown brand X`.
- **KPI**: every KPI of the plan is a count KPI of the `partner` unit without slice sets (`The KPI X cannot be used in a distribution plan`).
  Unlike the company plan, brand is a line key here, not a KPI slice: a brand slice on the KPI would conflict with it, so the KPI carries
  none. The KPI threshold (minimum net shipment) applies to the count.
- `sales_plan.departmentErpId` is null (the company plan migration `1791811200000` dropped the NOT NULL; the distribution migration runs after it). A distribution plan holds distribution lines only and no other plan
  ever holds one (`A distribution plan holds distribution lines only` / `Distribution lines belong to a distribution plan`).
  A distribution model makes distribution plans only and distribution lines need a distribution model (`...belong to a plan of a distribution model`).
- Sites (delivery points) are not counted: the counting unit is the partner until the delivery-site fact exists (P3.7).

## Rules shared with the other plans

- Edits: `saveSalesPlanLines` (replace all lines of the draft; the territory and brand masters are checked again),
  `updateSalesPlanLines` (the count), under the plan lock; a line cannot get children (`canAddChildren` false).
  The lock serializes concurrent writers of one line; the last writer wins and one row stays.
- **Approval is closed.** Submitting the whole plan or a line is refused with `DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE`
  (the message starts with the code). Nothing is sent to Work: no part, request or outbox row is written. The approvals contract has no
  distribution scope kind and a distribution plan must not go up as a department. The part list of a distribution plan is empty.
  `submitBlock` returns the same code first for a distribution line.
- Consequences: a distribution plan never has an approved version or an effective version, so it is never "revised from an approved
  version" and cannot be cancelled by request (`canCancel` false). A draft is closed with `cancelSalesPlanDraft`; `reviseSalesPlan` then
  opens the next draft with the lines copied (no justification needed). When the contract gets its scope kind, submission is switched on in the part
  service and the part, decision and revision machinery applies; revising an approved plan then needs a justification as for every plan.
- Change journal and coverage: no new entity, so the journal and coverage guard tests are unchanged.

## Access

Same rights as other plans (`ReadSalesPlans`, `EditSalesPlans`, `SubmitSalesPlans`).

- **Write**: the plan is company-wide data: only the company-wide scope (`scope.kind = all`) creates a distribution plan, and only the plan owner
  or the company-wide scope changes its lines. The creator owns it.
- **Read**: the company-wide scope and the owner see every line. A head or a manager (team or own scope) sees the plan, its revisions and
  the lines of the territories whose head is in their reporting hierarchy (the caller and every subordinate at any depth); a line of another territory
  answers like a missing line. `PlanScope.territoryIds` carries the territory ids of the caller's hierarchy (`territoryIdsOfHeads`); it is empty
  for a scope without a team. A reader never gets `editable`, `proposable`, `canAllocate` or `canAddChildren`.
- Plan list, card, lines, versions, diff and fact use the same visibility, so a person with no territory in the plan finds no plan.

## Fact

`salesPlanFact` per line: the number of partners of the territory that bought the brand in the plan month, from the same count source the
territory plans use (`CustomerBaseAnalyticsService.countActiveUnits`): the partners of the primary territory on the counted day (the last
day of the month, today for a running one) with the counterparties linked to them that day, a manufacturer filter of the brand, the KPI
threshold; a partner is counted when one of its counterparties is. The figure is of one month and is never added across lines.
`factBase` is the number of partners of the territory that day. One analytics call is made per line and counts against the call budget of the read.

The figure is null with a typed reason (`unavailableReason`) when: the month has not started (`period not started`), the territory is not primary
or gone (`no customer set`), a product range of the territory changed the customer set (`product range not counted`), the caller does not see all
partners (`customers hidden`), the request is too large (`fact request too large`), the analytics service does not answer
(`analytics unavailable`), or the caller has no analytics right (`no analytics right`). A territory without partners shows 0 and asks nothing.

## GraphQL admin API (for the manager portal)

- `SalesPlanLineKind` gains `distribution`; `SalesPlan.departmentErpId` is nullable (null = company or distribution plan; the model kind tells them apart).
- `CreateSalesPlanInput.modelId` may be a distribution model; then `distributionLines: [SalesPlanDistributionLineInput!]`
  (`territoryId: ID!`, `brandErpId: String!`, `metric: String!`, `count: Int!`), `kpiCodes` are count KPIs of partners, the period is one calendar
  month, and there is no department, territory or parent plan. `createSalesPlan` is allowed to the company-wide scope only.
- `SalesPlanLine` gains `territoryId: ID` and `brandErpId: String` (set for distribution lines); `subjectName` is `<territory name> / <brand name>`.
- Territory and brand pickers: the existing territory list and the brand picker `salesSliceSubjectOptions(dimension: brand)`.
- Lines: `salesPlanLines`, `saveSalesPlanLines` (kind `distribution`, `subjectId` as above), `updateSalesPlanLines`; fact: `salesPlanFact`.
- Errors (UserInputError text): `Unknown or inactive territory N`, `Unknown brand X`, `The KPI X cannot be used in a distribution plan: ...`,
  `A distribution plan covers exactly one calendar month`, `The model already has a plan for this month`, `A distribution plan has no department`,
  `A distribution plan has no territory plan or parent plan`, `A count is a whole number from 0 to 999999999`, the line-kind messages above, and
  `DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE: a distribution plan cannot be sent for approval yet`. The manager portal shows no code of these
  (the plan part list is empty); the portal i18n needs `salesPlans.distributionPlan` and `salesPlans.lines.kind.distribution`, both added.

## Decisions and assumptions

- Brand is a line key, not a KPI slice (differs from the company plan): the plan holds one KPI and many brands, which is what a month x territory x brand
  grid needs, and brand validity and the fact are keyed by the line.
- Territory plans of the same territory are not touched; a distribution plan has no composition and no ranges.
- Replacing the lines of a draft re-checks all territories and brands, so a territory deactivated meanwhile must be removed from the draft first.
- A company plan and a distribution plan both have a null department, so the planning model kind tells them apart (`plan-model-kind.ts`):
  `isCompanyPlan` is true for the `financial` kind only, and the visibility filter hides `financial` plans from non-company-wide scopes, while distribution
  plans stay visible to heads and managers through the territory of their lines.

## Gaps

- Sites (delivery points) after P3.7; scenarios (P17) are not built.
- Approval waits for a distribution scope kind in the approvals contract.
- A line does not block deactivating its territory: the line then shows no fact (`no customer set`) and the draft must drop it before the next `saveSalesPlanLines`.
