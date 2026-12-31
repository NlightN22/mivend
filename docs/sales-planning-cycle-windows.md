# Cycle windows (design note, #471)

Owner decision (ADR-004, "Owner decisions 2026-12-31, addendum 2"): a client with a long or irregular order cycle is
planned inside the normal monthly plans. No territory per cycle, no second plan kind, plans stay monthly and additive.

## The problem

A plan has one period and one amount per line and metric; monthly plans are separate plans per territory and month.
A cycle window spans several monthly plans of one territory, so it cannot live on a line. It is data owned by
partner + territory + KPI; the monthly partner line only takes its amount from it.

## Data

- `sales_partner_cycle_window`: uuid, territoryId, partnerUuid, metric (KPI code), startMonth and endMonth (first day
  of the month, 1 to 12 months), target (minor units), method (`expected`, `even`, `history`), expectedMonth (method
  `expected` only), createdBy.
- `sales_partner_cycle_window_month`: windowId, territoryId, partnerUuid, metric, month, amount. The spread. A unique
  index on (territoryId, partnerUuid, metric, month) makes an overlap of two windows impossible at the database level;
  the service checks first and answers a typed error (`CYCLE_WINDOW_OVERLAP`).
- `sales_partner_cycle_profile`: partnerUuid (unique), orderCycleMonths (1 to 12 or null), tenderDriven. The partner
  attributes live in the planning plugin, not on the partner row.

## Spread

Reuses `splitByWeights` (largest remainder, sum preserved, ties by key): `expected` gives all of the target to the
expected month (weight 1 for that month, 0 for the rest); `even` weight 1 per month; `history` weights are the fact of
the same calendar month one year earlier, read through `AllocationHistoryService` (the plan fact path). A history
that cannot be read refuses the whole write (`HISTORY_UNAVAILABLE`); a history of all zeros refuses with `NO_BASIS`.

## Feeding the monthly lines

Window create and update take the plan lock of every affected monthly plan of the territory, in plan
id order, and inside the same transaction refresh the partner line (target and amount) of the window metric in the
DRAFT version of each month's plan. The spread reaches lines in exactly two cases: on a window write (the drafts that
exist at that moment) and when a partner line is added to a draft (`feedNewLines` in `changeUnder`, which replaces the
typed target and amount of that new line). Nothing refreshes a draft when it is opened.

- An approved or submitted version is never touched. A window changed after approval does not reach the next edition
  (a draft copied from the approved version) until the window is saved again.
- A month with no plan yet keeps only its spread row; it applies when a partner line is added to that month's draft.
- Shrinking or removing a window leaves the amounts already on drafts of months that left the window as they are
  (plain manual amounts); only the spread rows go.
- The parent lines are not rewritten: the partner line changes and the reconciliation gap of the parent shows the
  difference, the same signal as for any hand edit. Heads see the gap, no silent redistribution.

## Fact

Per month: the existing plan fact of the partner line. Cumulative: `cycleWindowProgress` returns for each month of
the window the monthly plan (spread), the monthly fact, and the running totals of both plus the window target. An
empty month before the expected order therefore reads as "cumulative fact below cumulative plan", not as a failed
month. A month whose fact cannot be read gives null and stops the running fact total (never a zero).

## Visibility

A window is visible to the caller only when a month line of that partner is visible to the caller (line access of
the plan: owner of the line or above it, or a whole-plan reader). A head never sees windows of partners that are
not under the head's own lines. Writes need `EditSalesPlans`, the authority to plan for the territory (the company scope, or the territory head in the caller's reporting team, the same rule as creating a territory plan; an unknown territory is refused, a window outside that authority is not found for update and remove), the partner in the caller's partner scope and write
access on the partner line of every touched draft month; a month without a plan yet takes the spread row only.

## Order cycle default

The default suggestion would come from the median interval between a partner's orders. The analytics contract
serves turnover aggregates only, not an order list, and no new contract is allowed, so the default is skipped: the
cycle is entered by hand on the profile.

## Concurrency

All writes of a partner+metric are serialised by the plan locks of the months (always taken in id order) and by the
unique spread index as a last line of defence; two concurrent creates of overlapping windows yield one success and
one `CYCLE_WINDOW_OVERLAP`.

## Manager portal (UI notes)

- Entry: the partners tab of a territory plan has an "Order cycle" column; its button opens the window dialog of that
  partner line and KPI (the existing window shows its months). Without `EditSalesPlans` or outside a draft the button
  is disabled with a reason (`MvPermissionButton`), never hidden; an existing window can still be opened read only.
- Dialog: first month, length 1 to 12, one target, method, expected month (method `expected`), a spread preview, the
  progress table of an existing window and the partner's order cycle block (cycle months, tender flag).
- The backend has no preview query, so the preview is computed in `utils/cycleWindowSpread.ts` with the server's
  largest remainder rule (sum preserved, ties to the earlier month). The `history` method has no client preview: it needs
  the year-earlier fact, so the spread is shown after the save.
- Progress shows plan, fact and running totals per month; an unreadable fact is "No data" and stops the running
  fact total, never a zero.
- Typed errors (`CYCLE_WINDOW_OVERLAP`, `CYCLE_WINDOW_RANGE`, `CYCLE_WINDOW_EXPECTED_MONTH`, `HISTORY_UNAVAILABLE`,
  `NO_BASIS`, forbidden) are translated by code. The dialog hint states that a change after approval reaches the next
  edition only after the window is saved again, and that removing or shrinking keeps earlier draft amounts.
