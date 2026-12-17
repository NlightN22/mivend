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
- `sales_plan.departmentErpId` is null for a company plan. One company plan exists per model and month (`IDX_sales_plan_company_period`, partial on a null
  department); department plans keep their own unique index unchanged.

## Rules shared with the other plans

- Edits go through the same services: `saveSalesPlanLines` (add/remove companies, whole draft), `updateSalesPlanLines` (amounts), proposals, under the
  plan lock; a submitted or approved part locks its lines; revising an approved plan copies the lines into a new draft.
- Approval is closed. Submitting a company line or the whole plan is refused with `COMPANY_PLAN_APPROVAL_NOT_AVAILABLE` (the parts list shows
  `canSubmit` false with that `blockedReason`); no part, request or outbox row is written. The approvals contract has no `company` scope kind
  (`planScope.kind` is manager, head or department) and a company part must not go up as a department. Submission is switched on in the next commit
  after the Work `company` kind is pinned; the part, decision and revision machinery for a company line is already in place. A revision of an effective
  company plan is still allowed.
- Cancellation of an effective company plan is not offered (`canCancel` false; the request is refused): a company plan is revised instead.
- Change journal and coverage: no new entity, so the journal and the coverage guard tests are unchanged.

## Access

Same rights as other plans (`ReadSalesPlans`, `EditSalesPlans`, `SubmitSalesPlans`). Company data is company-wide, not hierarchy-scoped
(`docs/access-control.md`, plan scope): only the company-wide scope (`scope.kind = all`) creates, sees, edits a company plan (submission is closed). A plan
head, a manager or the owner of a downgraded account sees no company plan (list, card, lines and fact answer as for a missing plan), and
`salesPlanSubjectOptions(kind: company)` is empty for them.

## Fact

Per month and segment of the KPI's slice sets, the fact of a company line is the organization figure from the analytics service
(`ORGANIZATION` dimension of the orders or the sales analytics, by the plan basis; brand filters apply on the orders basis); segments are added up. A company with
no sales in a complete answer shows 0. The figure is null with a typed reason when: the analytics service answers nothing or only for some customers
(`analytics unavailable`), currencies differ (`mixed currencies`), the KPI is a count or gross-profit KPI or has product rules
(`unsupported for a company line` / `unsupported filter`), a slice set is empty or unsupported on the sales basis. Nothing is stored.

## GraphQL admin API (for the manager portal)

- `SalesPlanLineKind` and `SalesPlanPartKind` gain `company`.
- `SalesPlan.departmentErpId` is nullable (null = company plan); `modelKindCode` is `financial` for a company plan (already exposed).
- `CreateSalesPlanInput.modelId` may be a financial model; then `companyLines: [SalesPlanCompanyLineInput!]` (`companyErpId`, `metric`, `amount` in minor units,
  target = amount) and no department, territory or parent plan; the period must be one calendar month.
- `salesPlanSubjectOptions(kind: company, search, take)` returns `{subjectId, name}` of active companies (company-wide scope only).
- Lines are read as before (`salesPlanLines`, `kind: company`, `subjectName` = legal name); the fact as `salesPlanFact`.
- Errors: `Unknown or inactive company X`, `A financial plan covers exactly one calendar month`, `The model already has a plan for this month`,
  `A company plan holds company lines only`, `Company lines belong to a company plan`, `A company plan is revised, not cancelled`.

## Gaps

- Brand is a KPI slice, not a column; a financial plan by brand needs one KPI per brand.
- The company fact keeps the plan basis rules of the analytics service; gross profit and count KPIs have no company fact yet.
- The approvals contract change (company scope kind) belongs to the approvals service.
