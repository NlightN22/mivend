# Sales planning, stage 5: performance (facts, attribution, reconciliation)

Epic #471, ADR-007. Short design note and test plan for the remainder of stage 5. It records what is built, what this
slice builds and what stays out, so that the audit reads one place.

## Already built (do not rebuild)

- Facts are read from the analytics service per plan version: the customers of the line, the plan basis, the period,
  by membership days; days nobody held go to the former holder until the move day (`docs/sales-planning.md`, "Fact and
  plan against fact"). Nothing is stored back.
- The metric registry (`sales_plan_metric`) holds code, unit, additive flag, fact source, filters and a definition
  version that a plan freezes.

## Decision: attribution stays a read-time rule

ADR-007 names `sales_attribution` rows (fact, partner, territory, position, role, weight). The owner rules say the
fact lives in the analytics service and mivend never stores a copy of it. So mivend does not store attribution rows:
the attribution is the rule the fact reader applies (primary owner by business date, membership days, unheld days),
named and versioned in the metric definition, and shown in the card as the attribution policy. A stored table with
auxiliary roles and share weights is out of scope (the epic says "share attribution" is not in scope).

## This slice

1. **P5.1 Metric definition fields** (needs one migration stamp from release): `timeSemantics` (`business_date`),
   `attributionPolicy` (`primary_owner_by_date`), `supportedDimensions` (list of `partner`, `territory`, `manager`),
   all data with defaults, edited with the metric, bumping `definitionVersion`. Exposed on `salesPlanKpis`; no portal form yet.
2. **P5.3 Reconciliation of plan against fact** is already covered, so nothing new is built: the territory plan line
   shows the members' fact and `outsideFact` (the assignee's turnover outside the members, `outsideOfLines`), the unheld
   days go to the former holder, a figure is `null` and never zero when analytics does not answer, and the call count
   is bounded (`MAX_FACT_CALLS`, the sales-window budget, the partner-scale test `sales-plan-coverage-scale`). A second
   "reconciliation read" would repeat these figures from the same source, so it is not added.

Out of scope: As Was / As Is / As Planned switch (needs the analytics service to answer by the historical structure,
an analytics contract change; kept as an open item on #471, not decided here), auxiliary roles, share weights.

## Test plan

- Changed behavior: metric fields (API only, no portal form in this slice).
- Invariants: a metric edit bumps the definition version; an edit without the fields keeps them; unknown values are
  refused.
- Scope: the KPI settings are managed by holders of the KPI right (unchanged, existing negative cases).
- Failure modes: unknown time semantics, attribution policy or dimension; empty dimension list.
- Placement: unit for `kpiSemantics`; integration (real Postgres) extends the KPI edit test: defaults, narrowing,
  refusal, version bump.
- Reused: `kpi-freeze.int.test.ts`.
- Omitted: no e2e, no portal form (values are fixed by the registry today), no snapshot of the fields into the plan
  version (they describe how the fact is read, the fact reader is not switched by them yet).
