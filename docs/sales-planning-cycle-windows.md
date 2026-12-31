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

Window writes (create, update, remove) take the plan lock of every affected monthly plan of the territory, in plan
id order, and inside the same transaction refresh the partner line (target and amount) of the window metric in the
DRAFT version of each month's plan. A line is also refreshed when it is added to a draft (`changeUnder`) through the
same service. Rules:

- An approved or submitted version is never touched. A window change reaches only drafts that exist now and the
  next editions made from the effective version later (the next draft copies the approved amounts, and the window
  refresh then applies when the draft is opened for edit).
- A month with no plan yet gets its amount when its draft is created, from the stored spread row.
- A removed window leaves the amounts already on drafts as they are (they become plain manual amounts); only the
  spread rows go.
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
not under the head's own lines. Writes need `EditSalesPlans`, the partner in the caller's partner scope and write
access on the partner line of every touched draft month; a month without a plan yet takes the spread row only.

## Order cycle default

The default suggestion would come from the median interval between a partner's orders. The analytics contract
serves turnover aggregates only, not an order list, and no new contract is allowed, so the default is skipped: the
cycle is entered by hand on the profile.

## Concurrency

All writes of a partner+metric are serialised by the plan locks of the months (always taken in id order) and by the
unique spread index as a last line of defence; two concurrent creates of overlapping windows yield one success and
one `CYCLE_WINDOW_OVERLAP`.
