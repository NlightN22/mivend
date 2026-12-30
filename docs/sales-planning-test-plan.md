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

## Result table (appended per run)

| Run date | Step | Result (pass / fail / limit) | Where to look (plan number, part number) | Note |
| --- | --- | --- | --- | --- |
