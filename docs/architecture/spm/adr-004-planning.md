# ADR-004: Multidimensional planning

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

Do not limit plans to customer rows. Choose a typed multidimensional model instead of a simple chain partner-territory-manager-plan and instead of a universal EPM metaplatform.

| Entity | Purpose |
|---|---|
| planning_model / version | allowed dimensions, granularity, metrics, reconciliation and calculation rules |
| planning_cycle | planning campaign, calendar, deadlines, owners |
| plan | stable identity of a plan and its purpose |
| plan_version | edition immutable after approval, reference to the model and snapshots |
| plan_scenario | base, optimistic, stress and other scenarios |
| plan_target | target value at a specific intersection |
| plan_allocation | link of the source target and the distributed target, method and amount/share |
| plan_scope_snapshot | fixed versions of dimensions, rules and membership |
| sales_quota | obligation of a position/employee for a result, reference to a target if any |
| forecast_version / forecast_value | expected result at the forecast date |
| metric_definition / version | calculation method of a metric |
| performance_result | derived calculation result, origin and version |

Budget, commercial target, quota, forecast, fact and potential are different semantic types. Do not overwrite an approved plan with a forecast. Not every type must be implemented at once.

## Plan models

| Model | Example granularity | Metrics |
|---|---|---|
| Financial plan | month x company x brand | revenue, gross profit |
| Department plan | month x department x channel | revenue, margin |
| Territory plan | month x territory x product group | revenue, liters |
| Partner development plan | month x partner x brand | revenue, growth, assortment |
| Distribution plan | month x territory x brand | active sites, coverage |
| Site plan | month x site x brand | activity, assortment |
| Personal quota | month x position x metric | sales, new customers |
| Procurement plan (future) | month x supplier x product | quantity, cost |

The metric is part of the key of a target cell. Within a plan version the key is unique. The model defines mandatory/allowed dimensions and their levels. A missing dimension means no detail, not an unknown value; an unknown actual dimension is a separate state. Do not mix totals of different levels with detail rows as additive records.

## Storage

Prefer typed tables/logical target sets with FKs to known dimensions, model-specific keys and granularity checks. A shared metadata registry and a common API are allowed. Do not use uncontrolled JSON or EAV as the source of financial target values. The choice between separate tables and one shared typed table is made after checking queries and volumes. Amounts are decimal; currency, quantity and unit are explicit. The rounding policy is fixed. Do not aggregate currencies without conversion rules.

## Top-down / bottom-up / hybrid

A head sets the overall target, employees propose detail, reconciliation removes discrepancies. Store the source target, child allocations, independent targets and the remainder separately. Example: a territory target of 300 = 120 + 95 + 70 of child targets + 15 reserve. Do not sum parent and child plans. Keep the allocation method: manual, proportional to history, potential, seasonality or agreed coefficients.

For additive values check sum preservation, rounding and limit overrun. Independent quotas and the budget may differ in meaning, but the discrepancy must be explicitly agreed before publishing; unreconciled decompositions are blocked. Percentages, unique customers, coverage and balances are not summed automatically: they need their own rules and recalculation at the target level. If a plan by brands and a plan by territories both exist, the brand x territory distribution is not known. Do not generate intersections without an actual, agreed distribution.

## Lifecycle

Draft -> agreement -> approval -> publication/in force -> closing. Return for rework; a new edition for corrections. An approved version is immutable; keep the original budget, the current edition and the history. Do not rewrite plans when a customer, territory, brand composition or manager changes. Each model must use one of the three composition policies below. When a customer is transferred mid-month, redistribution of the quota/target is a separate decision; facts do not change. Support the validity period of a version, its status and a publication audit; do not allow two competing current editions for one assignment and period.

Flowable owns the approval route, timers, returns and escalations; domain data and invariants stay in PostgreSQL. Commands are idempotent, the version is checked on approval and on event redelivery. Reuse the existing implemented lifecycle after checking invariants; do not rewrite it without a reason.

## Plan composition policies (mandatory)

| Policy | Semantics | Default |
|---|---|---|
| FIXED | Participant set fixed at the approval date | Separate distribution target programs |
| DYNAMIC | Participants on the business date of the operation | Sales and gross profit |
| HYBRID | Fixed target base plus separately accounted development | Special programs |

In dynamic mode a membership change does not change the approved target amount. In fixed mode new participants do not change the base without a new version. In hybrid mode overlapping results are not summed. The policy is set by the model, not by an arbitrary manager switch. Store versions of rules and dimensions and references to snapshots; calculate with a reproducible watermark.

## Allocation and consistency

MVP: manual, by historical fact, by given weights; extension: even, seasonality, potential, combined. Dry-run, explicit history base and period, adjustment before approval, deterministic rounding and zero-weight handling. Detail down to the partner is not required. Drafts may diverge; approving a decomposition with a discrepancy is blocked, except an explicitly agreed reserve. Distinct counts and ratios use special rules, not a sum. Independent targets may overlap and are not summed automatically. Company, branch, department, territory, partner, site, position and employee are possible subjects, not a mandatory single hierarchy.

## Acceptance

300 = 120 + 95 + 70 + 15 reserve (if allowed), not 585. A plan by brands and territories does not automatically create a brand x territory intersection. A new partner in mid-month is included only according to the policy. Approved editions do not change on transfers. The concrete SQL schema and indexes need load verification; the principle of typed storage is chosen, not a concrete DDL.

## Owner decisions 2026-12-31 (addendum)

- All plans are by shipments (sales basis, net of returns); the orders basis is not offered by default. Plans stay monthly; a yearly figure is a draft or the sum of months, not a separate plan kind.
- Brand plans (manufacturer slices) are the main use, money and weight alike; fact by brand on the sales basis goes through the analytics manufacturer filter.
- The company plan is for the whole company (`all-companies`); one organization is only an optional slice, like a brand or a product group, and slices may be combined.
- A gap between plan levels is information only; the general director does not approve his own plan (approver equals initiator is approved automatically by the approvals service).
- Product groups are shown as a hierarchy in every picker, a group means its subtree (issue #551).

## Owner decisions 2026-12-31 (chain and cycles, addendum 2)

- **One chain.** The company target is set by the general director per KPI and slice, then assigned to the heads of the territories (not to the territories themselves). Each head splits it over territory managers and partners, a manager over the own partners. Every level shows its own amount, what is distributed and the remainder; the gap is information only and never blocks. Coverage stays the job of the primary territories (one primary territory per partner for the whole company since 2027-01-01, the "without territory" control); the chain adds the amount gap on top of it.
- **Visibility is the reporting hierarchy.** A person sees the own line and everything below it, and the remainder of the own line. Never a peer's or another branch's plan; a parent sees the whole subtree. A figure outside the caller's lines is neither shown nor summed.
- **The amount from above is pinned.** A territory head's top line carries the assigned amount; the head cannot change it, a change comes from above as a new edition of the company plan. Approved editions stay immutable.
- **No plan of a department without a territory for new plans.** A department is the sum of its territories and heads; existing plans stay readable.
- **Order cycles.** A territory is coverage and responsibility, never a cycle (no territory per order cycle). The plan stays monthly and additive. A partner line may carry an optional cycle window (a quarter, half a year or any run of months, up to one year) with one target for the window, spread over its months (all in the expected month, evenly, or by history); the monthly amounts stay the additive truth for the tree. Fact is shown per month and cumulative over the window. Order cycle and a tender flag are partner attributes; the default cycle comes from the median interval between orders. No second plan and no overlap rule is involved. Sources: aggregate-then-disaggregate and temporal hierarchies for intermittent demand (Nikolopoulos 2011, Kourentzes 2020).
- **Data and migrations (owner word, 2026-12-31, chat, translated).** Plans on the development integration contour may be deleted from the database whenever they get in the way. On the working (production) database migrations are allowed too: "the planning system is not used there at all, only territories are set"; territories stay the base unit, so the territory entity is kept. Before a package with a plan-data migration ships, the release session verifies by a read-only count that the plan tables on production are empty.
