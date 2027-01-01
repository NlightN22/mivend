---
name: planning-kpi-levels
description: Mandatory before adding or changing a plan KPI (unit, fact source, calculation method, slice filter), a plan level, a plan create form, allocation, fact read or plan approval body in sales planning. Owner rule 2027-01-01 - any KPI works on every level of the hierarchy; exceptions are written down, never silent.
---

# Planning: any KPI on every level of the hierarchy

Owner rule (2027-01-01, after weight could not be set for the whole company): plans follow the hierarchy (company, heads of
territories, managers, partners). A KPI is a measure defined once (unit, fact source, optional slice sets); whatever the KPI
is (money, gross profit, count, weight, any future one), the general director can set it at the top and every level below
can receive, split, plan and see it. A level or a form that offers fewer KPIs than the registry has is a defect, not a design.

## The levels and the places a KPI must be handled

Levels: company, territory head, manager, partner (distribution plans are a declared exception, see below).
For each KPI kind the whole chain must work, or the gap is a written exception:

1. Create forms and pickers (company, territory, distribution): the KPI is offered with its unit and input in that unit.
2. Amount storage and conversion (minor money units, grams, counts), one conversion helper per unit, both sides.
3. Assignment company to heads, split to managers and partners, remainder and gap display (information only).
4. Lines: create, update, allocate, change under, reconcile (sum preservation, rounding in integers).
5. Fact: every level reads or sums a fact; when a level has none the row says why (`noFact` reason), never a blank or zero.
6. Approval body: totals of the part in the KPI's unit (`docs/external-approvals.md`).
7. Read models: manager card, dashboard, plan page, totals, exports, notifications and their labels (ru and en).
8. Tests: one row per KPI kind in the level matrix test (below) and the concurrency and isolation tests of the touched writes.

## Adding a KPI kind, a unit or a calculation method

- List the eight places above in the plan, and for each say "works" or "exception with reason".
- Extend the level matrix test (KPI kind x level, asserting supported or the documented reason); a new kind without a row fails review.
- An exception needs the owner's word and a line in the table below with the reason and the issue that lifts it.
- A form filter such as "only money KPIs" is an exception and must be in the table; the form shows the KPI disabled with the reason
  (ADR-011), never hidden.

## Aggregation rules (owner decision 2027-01-01)

Each KPI kind has one aggregation rule; forms and levels read it, they never list units by hand.

- money, weight_kg: additive over the hierarchy (partner, manager, head, company), over slices and over time where the KPI says so.
- count of active partners: additive over the hierarchy inside one channel (a partner has one primary owner per channel), never
  across brands (slices) or months (one partner buys several brands and repeats).
- derived ratios (average weight or check per active partner, weighted distribution): computed from two planned KPIs by division
  at every level, never summed and never planned as a free number (display first, input only on a later owner decision).
- The separate distribution plan model is redundant: a distribution target is a count KPI with a brand slice set on an ordinary
  plan, set at the top and split down the hierarchy. The model stays in the backend until it is retired by a decision.

## Exceptions on record (keep this table true)

| KPI kind | Level or form | Why | Lifted by |
|---|---|---|---|
| count | company line | no company-wide figure by owner decision (counts add up inside one channel only); planned through the head assignments and shown per channel (`salesPlanCompanyCountChannels`) | decided, stays |
| count | company create form | no amount, an info notice; given per channel through the assignments | decided, stays |
| count | partner line | `COUNT_PARTNER_LINE`, a partner line stays a leaf | none |
| count | reconciliation on submit | skipped like other non-additive totals; the gap is information only | none |
| gross profit | fact of company lines | `unsupported for a company line`: no company-wide gross profit fact yet | #552 follow-up (sum of the territory facts, like weight) |
| count, weight | department plan without a territory | the create form hides them, count is refused by the backend (`COUNT_KPI_NEEDS_TERRITORY`); department-only plans are not offered for new plans | stays, legacy path |
| money, gross profit, weight | distribution plan | the distribution plan accepts only a count KPI of partners without slice sets; a parallel model, to be retired (see above) | decision after the level matrix test |

Lifted by #552 slices 1-5: weight and count KPIs in the company form, assignment to heads and managers, weight fact on company lines (sum of the approved primary territory plans of the month; one territory without an approved plan makes the line "no fact" with the reason `territory without plan`).

## Audit checklist (for a change to planning)

- Does any form, resolver or reader filter KPIs by unit or kind? Each such filter is in the table above or is removed.
- Is there a unit conversion written a second time instead of the shared helper?
- Does a level show a blank or zero where the fact is unknown instead of the reason?
- Does the matrix test cover the new kind at every level?
- Hierarchy axis: the reporting hierarchy, never department (skill reporting-hierarchy).
