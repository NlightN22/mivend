# Company financial plan (#471 P4.6, ADR-004)

A plan of the `financial` planning model: month x company x brand. It is built on the planning model registry
(`docs/sales-planning.md`, "Planning model") and reuses the plan, version, line, part and approval machinery of the department plan.

## Shape

- Seeded system model `system-financial` (kind `financial`, granularity `month`, composition policy DYNAMIC; dimensions month and company required,
  brand optional). It is created by migration `1791811200000-company-financial-plan` and by the bootstrap of synchronize contours.
  A model made by `createPlanningModel` with kind `financial` works the same way.
- **Month**: one plan covers exactly one calendar month (the model grain). The plan period is the month key.
- **Company**: a line of kind `company`, `subjectId` = the ERP id of the organization (`organization_requisites.erpId`, the master mivend
  already keeps; no new company entity). The company must exist and be active when a line is written (typed message `Unknown or inactive company ...`).
- **Brand**: not a line key. It is the brand slice set of the KPI the line is measured by, as in every plan: a KPI "turnover of brand X" is its own
  metric, so one company has one line per KPI (and per brand). Uniqueness is (version, company, KPI): the plan lock plus the unique index
  `IDX_sales_plan_line_company`.
- A company line is a top line and a leaf (no children). A company plan holds company lines only; a department plan never holds one.
- `sales_plan.departmentErpId` is null for a company plan. One live company plan exists per model and month (`IDX_sales_plan_company_period`, partial on a null
  department and `closed = false`); a plan whose versions are all withdrawn, rejected or cancelled is `closed` (kept in step with every version status change,
  `plan-closed-state.ts`) and does not block its month, like a territory plan. Reviving a closed plan beside a live one is refused. Department plans keep their own unique index unchanged.

## Rules shared with the other plans

- Edits go through the same services: `saveSalesPlanLines` (add/remove companies, whole draft), `updateSalesPlanLines` (amounts), proposals, under the
  plan lock; a submitted or approved part locks its lines; revising an approved plan copies the lines into a new draft.
- **Approval** goes through the approvals service like a department part (Work contract 6.40.0, `planScope.kind: company`). One part per
  company: it is anchored at the company's first line, covers all its KPI lines (they lock together) and needs no parts below it. The
  plan version is approved when every company's part is approved. The route is decided by the initiator.
- **Request** (`sales-plan.approval`): the common plan body with `salesPlan.scope {kind: company, subjectName: legal name}`,
  `salesPlan.department {id: company ERP id, name: legal name}` and `totals`: the money KPIs by fact source (`turnover`, `gross-profit`; one total per metric, the first KPI of a metric speaks for the company), plus `active-customers`
  when the company has exactly one count KPI. Other KPIs have no total in the contract; a company with none of these cannot be submitted
  (`PLAN_COMPANY_NO_TOTALS`).
- **Cancellation** is offered like for a department plan and cancels the whole plan. Its one `department` object carries the first company's
  ERP id and, as the name, the legal name of the only company of the plan, else "Организации компании (N)" (scope kind `company`).
- A distribution plan still cannot be sent for approval.
- Change journal and coverage: no new entity, so the journal and the coverage guard tests are unchanged.

## Access

Same rights as other plans (`ReadSalesPlans`, `EditSalesPlans`, `SubmitSalesPlans`). Company data is company-wide, not hierarchy-scoped
(`docs/access-control.md`, plan scope): only the company-wide scope (`scope.kind = all`) creates, sees, edits, submits and cancels a company plan. A plan
head, a manager or the owner of a downgraded account sees no company plan (list, card, lines and fact answer as for a missing plan), and
`salesPlanSubjectOptions(kind: company)` is empty for them.

## Fact

Per month and segment of the KPI's slice sets, the fact of a company line is the organization figure from the analytics service
(`ORGANIZATION` dimension of the orders or the sales analytics, by the plan basis; brand filters apply on the orders basis); segments are added up. A company with
no sales in a complete answer shows 0. The figure is null with a typed reason when: the analytics service answers nothing or only for some customers
(`analytics unavailable`), currencies differ (`mixed currencies`), the KPI is a gross-profit KPI or has product rules
(`unsupported for a company line` / `unsupported filter`; a weight KPI is summed over the territory plans of the month, see `docs/sales-planning.md`, "Weight KPIs"), a slice set is empty or unsupported on the sales basis. Nothing is stored.

## GraphQL admin API (for the manager portal)

- `SalesPlanLineKind` and `SalesPlanPartKind` gain `company`.
- `SalesPlan.departmentErpId` is nullable (null = company plan); `modelKindCode` is `financial` for a company plan (already exposed).
- `CreateSalesPlanInput.modelId` may be a financial model; then `companyLines: [SalesPlanCompanyLineInput!]` (`companyErpId`, `metric`, `amount` in minor units,
  target = amount) and no department, territory or parent plan; the period must be one calendar month.
- `salesPlanSubjectOptions(kind: company, search, take)` returns `{subjectId, name}` of active companies (company-wide scope only).
- Lines are read as before (`salesPlanLines`, `kind: company`, `subjectName` = legal name); the fact as `salesPlanFact`.
- Errors: `Unknown or inactive company X`, `A financial plan covers exactly one calendar month`, `The model already has a plan for this month`,
  `A company plan holds company lines only`, `Company lines belong to a company plan`.

## Whole company by default (owner, 2026-12-31)

- The company plan is one figure per KPI for **all organizations together**: the reserved subject `all-companies` on a
  company line needs no directory entry; its fact is the sum of the organization figures of the plan basis.
- A single organization is an additional setting of the create form (a slice like brand or product group); a KPI planned
  for `all-companies` cannot also have lines of single companies. Other slices (brand, product group, customer group,
  organization, and combinations of them) go through KPI slice sets, not through the company line.
- All plans are by shipments (sales basis) and monthly; a yearly figure is a draft or the sum of months.

## Assignment to territory heads (#471, owner 2026-12-31)

One chain: the general director sets the company target and **assigns parts of it to the heads of territories**; each head
splits the assigned amount over managers and partners in the territory plan.

- **Storage.** `sales_plan_company_assignment` (version, territory, KPI, amount; unique per version, territory and KPI). It is
  content of the company plan version: written only in a draft, copied by a revision (an approved edition stays immutable),
  approved with the plan; no new approval kind. Territory plans have no row here and company plans never do.
- **Write.** `setSalesPlanCompanyAssignments(versionId, items)` replaces the set under the plan lock; needs `EditSalesPlans`
  and the company-wide scope. Territories must be active, KPIs additive in the plan. The sum is never checked: the gap is information.
- **Read.** `salesPlanCompanyAssignments(month, versionId?)`: the company-wide scope reads every row (and any version with
  `versionId`); anyone else gets only the rows of the territories they head, from the approved company plan of the month; a peer
  sees nothing and a draft is never shown to a head.
- **Pinned amount.** A territory plan for exactly that month takes the assigned amount of its territory as the amount and target
  of its top (department) line and its head line, per KPI. The first draft write after the company plan is approved sets them; a
  write that changes either to anything else is refused with `PLAN_AMOUNT_PINNED`. The head splits below (the remainder and the
  distributed part are the per-line figures of the plan card). The pin changes only with a new edition of the company plan, which a
  head's next draft write follows. A territory plan with no assignment behaves as before.
- **Gap.** `salesPlanCompanyGap` per KPI: `assignedToHeads` and `notAssigned` next to the departments' figures.

## Gaps

- Brand is a KPI slice, not a column; a financial plan by brand needs one KPI per brand.
- The company fact keeps the plan basis rules of the analytics service; gross profit has no company fact yet. A count KPI has one company line whose fact is the sum of the
  primary territory counts (`docs/sales-planning.md`, "Count KPIs").
