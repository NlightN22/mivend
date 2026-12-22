# Overlapping rebates of one partner (#503)

Owner decision (2026-12-22): any overlap of two rebates of one partner is **forbidden outright**. No approval, policy or
exception lifts it; the answer to a clash is to change the period, the goods or the counterparties of one of the two.
This replaces the earlier route of a separate overlap approval with a compatibility policy (largest benefit, stacking,
priority, cap), which was removed with its table, calculation share, Work request and screens.

## The guard

Filing or activating an agreement and joining a program is refused with `OVERLAP` while another live rebate of the partner
(approval, active or suspended; an agreement or a joined program) overlaps in period, goods and counterparties; an unknown
scope counts as overlapping. Two agreements with the same metric and overlapping periods always clash; growth and turnover
are different metrics, so they clash only through goods, period and counterparties. A clash names the number of the other
rebate. Code: `rebate-live-overlap.ts`, `rebate-scope-overlap.ts`. The approval of a joining that was filed earlier is
refused at its result when another rebate overlaps by then.

## Calculation

Accrual, settlement, recalculation and recovery pay each document on its own scope; there is no share between documents
and no overlap trace. The migration `1791859000000` drops `rebate_overlap_approval`, its number sequence and the
`overlapTrace` columns (the table held no rows on production).

## Work

The approval kind `rebate.overlap` stays in the Work contract (removing it is a breaking major there) but mivend never
sends it and a result for it is not handled; Work has no such request on any contour.

Tests: `rebate-live-overlap.int.test.ts` (real Postgres: a clash is named, an old approved row lifts nothing, different
goods stand together), the assortment guard and program join tests.
