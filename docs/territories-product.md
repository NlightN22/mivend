# Territories: primary and product responsibility (concept)

Concept and business rules, not a database or API design. It extends `docs/territories.md`. Status: not built; the
implementation is split into separate issues that must keep the principles below.

## Situation

One counterparty can be served by several managers: the primary manager for the general range and a dedicated manager for
a brand or a product line (some customers are served this way). Both responsibilities are kept, with no duplicate counterparty
and no break of the one-primary-territory rule.

## Model

One entity "territory" with two types:

- **Primary**: assigns counterparties to the primary manager and covers the whole range not owned by a product territory
  of the same counterparty.
- **Product (overlay)**: assigns counterparties to a dedicated manager for a defined range. Own members, assignee,
  history, and its own plan.

Common fields: name, type, status, department, sales channel, members and their periods, assignee and history.
A product territory also has a range: brands, product groups, single products, exclusions. A price list is a pricing
tool, never the key of responsibility.

## Hard cuts and strict uniqueness

The slices that make responsibility unambiguous are fixed in data: **department x channel x counterparty x product x
validity period**. Every membership and every range has a start date and an optional end date.

- **Primary**: each active counterparty of a controlled department and channel has exactly one primary territory on any
  date. Two overlapping primary memberships are forbidden.
- **Product**: a counterparty may be in several product territories only if their product sets do not overlap on a date
  inside the department and channel. Uniqueness is checked on the effective set of products, never on brand or group
  ids alone (different rules can cover the same products). Overlapping ranges are allowed between territories with
  disjoint members or disjoint periods.
- **Priority**: a product territory wins over the primary one; the primary one receives the remaining range of that
  counterparty. No product territory is not a coverage violation.
- **Coverage invariant (KPI)**: for every active counterparty and every product inside a department, channel and date,
  exactly one responsible territory and one responsible manager are defined once assignees are set correctly.

Overlap checks run at creation, change and coming into force, for member additions and moves (bulk included), range
changes, period changes and restores, and when ERP product classification changes. A conflict shows the counterparty, the
overlapping range, the territories and the overlap period. Uniqueness is guaranteed on the server, also under concurrent
changes. Conflicts caused from outside (ERP reclassification) are detected and reported to those responsible; how they
are resolved in the meantime needs its own decision.

## Coverage KPIs to track

- Active controlled counterparties without a primary territory (the "without territory" list).
- Product overlap violations (a separate violation type, never mixed with the line above).
- Counterparties outside an approved plan ("outside the plan" is a different state from "without territory").
- Share of (counterparty x product) pairs with exactly one responsible territory.

## Plans and facts

Separate commercial responsibility, no double counting. The fact is split by sales lines, not by document: each line
gets its territory by department, channel, counterparty, product and operation date; a line in the range of a product
territory of the customer belongs to it, otherwise to the primary one. Plans use the same range split; consolidation
removes double counts. Example: a customer turnover of 1,000,000 with 200,000 in the range of a product territory gives
800,000 to the primary manager, 200,000 to the product one, 1,000,000 in total. Debt stays on the counterparty. Approved
plans are not changed automatically when members or ranges change; the approved members and range are versioned.

## Life cycle and moves

Members are kept continuously with a start and an optional end date. A new customer after plan approval is shown as
outside the plan. An active customer is never left without a primary territory; closing without a move is only for a
closed or inactive customer. A move between primary territories does not end product assignments (a change of department
or channel needs a compatibility check). Product moves are controlled and checked for range overlap; ending product
responsibility returns the range to the primary territory. Changes take effect on a set date, by default the start of
the next period. History of assignments, ranges and members must restore responsibility on any date.

A transfer request keeps its number, source and target, counterparties, reason, effective date, status and approver; for
a product move it shows the range transferred, and a partial range move must define both ranges and recheck overlaps.
The approval chain belongs to the common approvals service.

## Open design points

- Technical form of ranges and an efficient overlap check when ERP product data changes.
- Versioning of members and range, historical facts, returns and corrections.
- Approval routes for primary and product moves, partial range moves, department or channel changes.
- Resolution of conflicts caused by outside classification changes.
- Motivation credit model: separate credit is the base; keep it apart from the actual turnover.
