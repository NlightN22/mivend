# ADR-007: Facts, attribution and history

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

sales_fact: an atomic line of an economic document (source_system, document_id, line_id, revision/event_id, business_date, posted_at, counterparty_id, product_id, quantity, unit, revenue, cost, currency, delivery_site_id nullable, contract_id). Semantics of VAT, returns, discounts, cancellations and revenue recognition are agreed with the ERP. An order and a sales invoice are different kinds of facts; do not add them. A unique idempotent key; correcting events or versions with an unambiguous effective state. Do not change the primary fact on a customer transfer.

sales_attribution: reference to the fact, model/rules version, business_date, partner_id, territory_id, position_id, employee_id, product_scope_id, role, weight, attribution_version. Distinguish:
- financial fact: once;
- primary commercial credit: exactly 100% within a model, or explicitly unassigned;
- auxiliary participation: non-additive with primary credit;
- local coverage: a separate fact/attribution per site.

With future share attribution the sum of primary credit weights equals 1; do not mix different models in one total. Do not derive rights to documents from an assignment. Historical attribution is defined by the business date of the operation and rules versions; the event arrival time does not replace the business date. Late events and corrections are separate controlled recalculations with an audit. A return is attributed to the original sale when a reliable reference exists; otherwise an explicit separate policy applies with uncertainty marked.

## Historical modes

- As Was: structure and assignments on the operation date; evaluation of historical responsibility.
- As Is: historical facts laid onto the current portfolio and classifications; preparation of a new plan.
- As Planned: fact and targets in the scope of the fixed plan version, by its mapping rules.

Dated links and SCD2 for historical directories. Where needed distinguish effective time and recorded time. Fix the calculation date, source watermark, versions of the metric, attribution, plan and snapshots. Published KPI results are not recalculated silently. When historical assignments cannot be restored, mark the uncertainty; do not present current data as historical.

## Invariant: one primary territory per date (2027-01-01)

A partner's sales are attributed to exactly one primary territory per business date, whatever the sales segment; the same fact never reaches two primary territories, so roll-ups over the hierarchy and the company do not double count. At a transfer the old membership interval closes and the new one opens ([from,to)): operations before the date stay with the old territory, later ones go to the new one, exactly once each. As Was, As Is and As Planned work unchanged on these dated intervals (ADR-003 Decision update).

## Mandatory attribution matrix

| Result | Rule |
|---|---|
| Revenue, gross profit, volume | The primary sales owner of the product on the business date |
| Active base of partners / counterparties | Distinct over the scope and the metric method |
| New partner | The owner responsible for acquisition under the approved method |
| Distribution | The coverage owner of the site and the product |
| Visit | The actual performer |
| Return | Attribution of the original sale when linked |
| Customer recovery | The owner responsible under the recovery method |

A sales fact is a posted sales invoice; an order in progress, a payment, a balance and a presence observation are independent kinds of facts. By default revenue excludes VAT and cost comes from the ERP; verify the exact accounting semantics. When a position/employee changes on 15 January, history before the transfer stays as it was, later operations go to the new owner. A quota does not change automatically. Published results are not rewritten without a controlled recalculation.

History is mandatory for partner composition, territories, product scopes, segments, organizational structure, assignments and methods; not for every phone or comment. Validity intervals are [from,to). As Was, As Is and As Planned are independent modes; the last one respects the plan composition policy. Acceptance: return, event repeat, late event, classification change, customer transfer, incomplete history.
