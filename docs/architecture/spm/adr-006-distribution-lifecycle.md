# ADR-006: Active base, distribution, potential and lifecycle

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

The partner active base, the counterparty active base and the site active base are independent metrics. Activity is defined by the method: for example qualifying sales in a period, with an explicit rule for returns and a minimum amount where needed. For sites count unique site_id, not the number of links to counterparties. For a brand: distinct sites with qualifying activity for the brand; a total over several brands is recalculated, not added.

- Target base coverage: active target sites / all relevant target sites. Fix the composition of the denominator, the date, inclusion criteria, exclusions, registration completeness and version.
- Numeric distribution: outlets with confirmed product presence / relevant outlets of the market. If only the own customer base is known, call it coverage of that base, not market distribution.
- Weighted distribution: the share of category turnover that falls on outlets with presence, when the corresponding market data exists; do not introduce fictitious weights.
- Assortment coverage: availability of target SKUs against the matrix for a specific site/segment. Distinguish shipment from confirmed availability.
- An industrial site is a consumption/delivery object, not necessarily an outlet. Coverage and activity apply, but not automatically retail distribution.

## Physical coverage facts

A delivery to a chain's central warehouse does not prove goods in its stores. Do not multiply a fact across sites. Introduce delivery_site_id on a document/line where known, separate from the legal and payment address. For real presence provide site_product_observation (site, SKU/brand, date, availability, source, reliability), secondary-sales facts (sell_out_fact) and deliveries where data exists. Account for observation freshness. Unknown availability differs from absence. Central shipments without distribution count in partner revenue but not in the store active base. The interface and analytics show the share of facts with a known site and the completeness of the target base.

## Example

A chain with 42 sites, 30 active: coverage of its own target network is 71.43% provided all 42 are in the denominator. Partner active base = 1. Region-a 8/12, region-b 20/25, region-c 2/5. The overall percentage is 30/42, not the average of three percentages. Coverage and sales plans may have different owners.

## Initial activity methods

Active base of partners and counterparties: positive net sales over a parameterized period; active base of sites: confirmed delivery to a specific site over a period. A brand filter applies to the corresponding fact. 30/60/90 days or a calendar period are parameters of an approved version. Product presence is a separate observation metric, not a synonym of delivery. The operating status of an object is not purchase activity.

## Potential

An independent estimate entity potential_estimate: subject (partner/site/territory), product scope, period, value, unit, source, estimate date, reliability, author, version. Overlapping estimates are not summed. Example: annual potential 120000 L, fact 36000 L, target 50000 L; share 30%, unrealized potential 84000 L. An estimate is not a fact or an obligation. Full implementation later.

## Relationship lifecycle

Administrative status is separate from the computed commercial state: new, active, declining, fading, lost, recovered. Not a rigid linear chain: transitions follow a versioned method. MVP: purchase-activity windows; later an individual purchase cycle accounting for history and seasonality. A manager records the reason and actions, the system computes the state. The task service receives transition events for tasks, with no repeated tasks for one transition. Thresholds and sources are defined from data before rollout.

## Acceptance

A warehouse delivery does not activate the chain's stores. An unconfirmed site is not confirmed presence; an unknown market size is not replaced by the customer base size. 42 sites with 30 active give 71.43% coverage of the own base.
