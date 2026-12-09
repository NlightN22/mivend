# ADR-005: Metrics, targets, KPI

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

A metric is what and how to calculate. A dimension is an independent axis. A dimension value is a concrete brand, territory, etc. A filter selects a subset. A target sets a number at an intersection and a period. A quota assigns an obligation. A KPI defines the method of evaluating target/quota achievement, thresholds and weight. Do not create a metric such as "revenue of brand-a in region-a" separate from total revenue.

metric_definition: code, name, unit, source, grain, aggregation, supported_dimensions, time_semantics, direction, calculation_version, attribution_policy, data_quality_policy. Formulas come from registered, tested calculators, not user-written arbitrary SQL. The method is versioned.

| Metric | Aggregation rule |
|---|---|
| Revenue, gross profit, liters | sum of compatible facts |
| Active base | distinct over the chosen unit, not a sum of distinct lower levels |
| Margin | sum of profit / sum of revenue |
| Average check | revenue / number of orders by definition |
| Receivables | balance on a date, not a sum of daily balances |
| Coverage | active relevant objects / target base |
| Plan execution | fact / comparable target |

KPI: kpi_scheme_version, kpi_item (metric_version, reference to a target/quota, weight, thresholds, direction, over-achievement cap), kpi_assignment (position/employee, period), kpi_result (result and origin). Define zero denominator, missing data, adjustments, weight normalization. Do not treat a missing fact as automatically zero when data is incomplete. Bonus payment is a separate contour with its own rules and fixing of results.

## Invariants and acceptance

The calculation scope is typed filters, optionally a named reusable set; not a separate formula per brand. A user picks ready metrics and does not write formulas. 30 and 25 active partners with 10 in common give 45, not 55. Margin is recalculated from sums. An unknown result, a zero denominator and a zero fact are distinguished. The method version is pinned in the target and in the result.
