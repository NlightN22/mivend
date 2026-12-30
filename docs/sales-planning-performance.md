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
   all data with defaults, edited with the metric, bumping `definitionVersion`. Shown on the plan card KPI source line.
2. **P5.3 Reconciliation of plan against fact** (no migration): for a plan version the control row set
   `total fact of the plan scope` = `sum of the partner facts` + `outside the members` + `unheld days`. A difference
   is shown as "not attributed" with its amount and is never hidden; a fact counted twice (partner in two lines)
   is reported. Read-only query `salesPlanFactReconciliation(planId)`, right `ReadSalesPlans` plus `ReadAnalytics`,
   scope as the plan card. Call limits: one analytics call per KPI for the total and the existing paged partner read
   for the parts; checked at partner scale with the bounded-read ceilings, no new unbounded read.

Out of scope: As Was / As Is / As Planned switch (needs the analytics service to answer by the historical structure,
an analytics contract change; a question for the owner, not decided here), auxiliary roles, share weights.

## Test plan

- Changed behavior: metric fields and a reconciliation read.
- Invariants: fact is attributed exactly once; the unattributed remainder equals total minus attributed; a figure is
  `null`, never zero, when analytics does not answer; a metric edit bumps the version and a plan keeps its frozen one.
- Scope: reconciliation only for callers who may read the plan and analytics; a head sees only own lines and below.
- Failure modes: analytics unreachable, answer limited to the caller's analytics scope, partner in two lines.
- Placement: unit for the pure reconciliation rule (sums, double count, null); integration on real Postgres for the
  scope refusals (manager of another line, no `ReadAnalytics`) and the metric edit version bump; manager unit for the
  panel; screenshots ru/en light/dark.
- Reused: the fact reader and its analytics stub from the existing plan-fact integration tests.
- Omitted: no e2e (covered by the contour run recorded in `docs/sales-planning-test-plan.md`).
