# Sales planning: end-to-end test plan

A written scenario for a manual run on the integration contour, from a new plan to a closed period, for both plan kinds.
Rules and models: `docs/sales-planning.md`, `docs/territories.md`; clicks: `docs/sales-planning-guide.md`.
Results of each run are appended to the table at the end, one row per step.

## Scope and rules

- Run only on the integration or dev contour, never on production. No SQL writes and no seeding: every entity is created
  through the manager portal or the admin API (`test-data-via-api`); SELECT is allowed to find subjects and read results.
- Approvals are decided by the external approvals service (dev instance); nothing is approved inside mivend.
- Periods are **monthly**. Territory total is required, the split by partners is optional (recorded decision, open to correction).
- Two kinds are covered: the **territory plan** (a target for a territory over a period in money) and the **product plan**
  (a KPI whose filter is a set of brands or product groups, measured in kilograms or money).
- Fact comes from the analytics service. A contour with few shipments shows zero or "not answering"; that is reported as a
  limit of the data, never as a pass of the fact check.

## Lifecycle covered

| Stage | State of the version | What must be visible |
| --- | --- | --- |
| New | draft | plan and target; fact shown, not final |
| Sent | submitted (parts go bottom-up) | locked lines, part numbers, approval state |
| Active | approved, period running | effective version, plan against fact, gap |
| Closed | period ended | final fact, gap sign, attainment readable per line |
| Not fulfilled path | cancel or return/reject | reason, revision path, journal |

"Fulfilled" and "not fulfilled" are read from the gap (fact minus plan) after the period ends; no stored verdict exists.

## Subjects (chosen by SELECT, recorded in the result table)

- A territory with a head and an assignee linked to ERP users, at least three partner members, a manager above the partners.
- A second manager of another department (negative checks) and a user without planning rights.
- One approved brand slice set and one KPI in kilograms over it; the money KPI of order turnover.

## Territory plan

| # | Step | Expected |
| --- | --- | --- |
| T1 | Head creates a monthly plan for the territory (basis orders, turnover KPI) | draft with department and head lines; the composition lists the members |
| T2 | Create without a total | refused; total is required |
| T3 | Type the total, allocate by weights, apply | lines sum to the total, remainder zero |
| T4 | Leave the partner split empty, send | allowed: split is optional; part goes up with the total |
| T5 | Split by partners on a second plan and send | part sent, number `<plan>-<NN>-<ordinal>` |
| T6 | Manager of another department edits the line, presses send | refused |
| T7 | Edit a sent line | refused, locked |
| T8 | Approver decides approved on the approvals service dev | version approved, lines locked, journal has submit and approval |
| T9 | Open the plan card while the period runs | plan against fact visible per level, gap shown, fact time shown |
| T10 | Returned or rejected decision on another plan | part back to the author with the comment; revision creates a draft |
| T11 | Cancel an approved plan with a reason, approve the cancellation | plan not effective, revision allowed |
| T12 | Plan whose period has ended | final fact and gap per line; sign of the gap tells fulfilled or not |
| T13 | Move a partner to another territory mid-period | fact splits by membership days; frozen lines unchanged |

## Product plan

| # | Step | Expected |
| --- | --- | --- |
| P1 | Create or pick the brand slice set (approved) and the kilogram KPI | KPI listed with unit kg and its filter |
| P2 | Create a monthly plan with the kilogram KPI | draft with kilogram lines |
| P3 | Type kilograms (decimal text, locale separators), allocate | stored as whole grams, shown as kilograms |
| P4 | Send | request body carries a decimal kilogram total (`weight-kg`), no unit field |
| P5 | Approve on the approvals service dev | approved, locked |
| P6 | Plan against fact in kilograms | fact from product weight; lines without weight are counted, not dropped |
| P7 | Plan whose period has ended | final kilogram fact and gap per line |
| P8 | Return path and revision of a product plan | same as T10 |

## Cross-cutting

| # | Check | Expected |
| --- | --- | --- |
| X1 | Roles: head, manager, marketer, user without planning rights | each sees and edits only its scope; denied actions refused |
| X2 | Plan totals page | consolidated plan per partner over both kinds, no double count |
| X3 | Russian and English, light and dark, 390 px on the changed pages | no overflow, no raw keys |
| X4 | Approvals service unreachable | delay, never an error to the user |

## Result table (run 1, integration contour, 2026-12-30)

Plans: territory plans 1000000009 (Dec, with revision 02), 1000000010 (Jan), 1000000011 (Mar, partner split); product plan
1000000012 (Feb, kilograms). Approval ids are on the approvals service dev instance. Screenshots: ru/en, light/dark.

| Step | Result | Where to look | Note |
| --- | --- | --- | --- |
| T1 | pass | plans 9, 10, 11 | composition lists dept, head, manager, 3 partners |
| T2 | fail, fixed (F1) | plan 10 part 01 | a zero part was sent; now refused |
| T3, T4 | pass | plan 10 | total typed, remainder kept as reserve, no split (F2) |
| T5 | pass | plan 11 part 01 | split 1/3 each, number `<plan>-01-01` |
| T6 | pass | other-department manager | plan and lines not found for them |
| T7 | pass | plan 10 | edit refused: line belongs to a submitted part |
| T8 | pass | plans 9, 10, 12 | all three parts approved, version approved |
| T9 | pass | plan 9 card | plan 30 000.00, fact 12 323.00, gap -17 677.00 |
| T10 | pass | plan 10 rev 2; plan 11 head part | rejected then resent and approved; head part of 11 returned with comment |
| T11, T13 | not run | | cancel and mid-period move not exercised |
| T12 | limit (F3, F4) | plan 9 rev 02: plan 10 000.00, fact 12 323.00, gap +2 323.00 | period ends 2026-12-31; fulfilled read from the gap sign only |
| P1 | limit | KPI Weight probe kg | has no brand filter; a brand-filtered KPI not run |
| P2, P4, P5 | pass | plan 12 | grams stored, request total in kilograms, approved |
| P3 | partial | plan 12 | kilograms typed through the API as grams; the locale input was checked earlier |
| P6 | limit | plan 12 card | fact 0: the dev analytics has no shipment with weight |
| P7, P8 | not run | | |
| X1 | partial | | other-department manager denied; marketer not run |
| X3 | pass | out-planning-run | list and cards, ru/en, light/dark, desktop |
| X2, X4 | not run | | |

## Findings

| # | Step | Finding | Fix |
| --- | --- | --- | --- |
| F1 | T2 | A part whose own line has a zero amount in every KPI could be sent for approval | refused with "The part has no total", branch `fix/plan-part-zero-total` (pending audit) |
| F2 | T4 | The partner split is optional only when the remainder is kept as a reserve; without it the send is refused as not reconciled | by design, recorded |
| F3 | T1 | A territory whose assignee started after the period start gets no manager and partner lines; Refresh composition retakes them | fixed: the composition day is the later of the period start and today, as for a revision |
| F4 | T12 | The plan card showed the gap only; attainment percent and the fulfilled / not fulfilled word added on the plan card, read at view time | commit on the code branch |
| F5 | role walk | A manager or a head could not send a part from the portal; the only button sent the whole plan | per-part Send button in the Approval block, ru/en |
| F6 | role walk | A refused send showed a generic failure | refusals carry codes (`PART_*`), the reason is shown in words |
| F7 | role walk | Work routed the manager part and the head and department parts of one plan to different people at step salesHead; a dev test user decided for them | observation for the Work team, no mivend change |

## Run 2 (role walk through the portal, plan 1000000013, January 2027)

| Step | Result | Note |
| --- | --- | --- |
| Manager opens the plan | pass | sees only the own line and partners, split typed, Send button in the Approval block |
| Manager sends the part | pass | status On approval, button gone |
| Head and department see the wait | pass | hint "The parts below must be approved first", whole-plan send refused with that reason |
| Head sends the part, then department | pass | each after the lower part was approved in Work |
| Approvals on Work dev | pass | steps decided by the dev test user in place of the routed approvers |

## Run 3 (kilogram plan against real shipments, December 2026)

| Step | Result | Note |
| --- | --- | --- |
| Six posted shipments with line weight created in the ERP dev base (1800 kg) | pass | reached the integration service and analytics, cost pass run once on analytics dev |
| Plan of the territory for the month on the sales basis, turnover and a kilogram KPI | pass | the kilogram fact exists on the sales basis only, so the earlier orders-basis plan of the month was cancelled through the approvals service first |
| Territory total set, evenly allocated to head, manager and partners | pass | every part has a total |
| Six parts sent bottom-up through the portal and approved in the approvals service | pass | manager, head, department, one part per KPI |
| Plan against fact in kilograms | pass | plan 1500 kg, fact 1800.78 kg (1800 kg of the six shipments plus 0.78 kg of other lines), attainment 120% |
| Plan against fact in money, same plan | pass | plan 30,000.00, fact 104,191.00, attainment 347% |
| Company plan against departments | pass | the department of a sales-basis plan against an orders-basis company plan shows as not counted for another basis |

| ID | Step | Finding | Fix |
| --- | --- | --- | --- |
| F8 | kilogram plan | A kilogram plan needs the sales basis, so it cannot share a period with an orders-basis plan of the same territory | by design (one plan per territory and period); the creator chooses the sales basis for kilogram plans |

