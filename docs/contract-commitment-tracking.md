# Tracking commitment fulfilment (#469, design note, not implemented)

A commitment is a minimum: the client signs up to buy a volume or an amount by a fixed end date, and exceeding it is good. The risk
is a shortfall. Orders are never judged against a commitment, there is no order check and no hold. Today `mode` is stored and shown
only; nothing watches progress. Nothing in this note is built. Both modes are tracked the same way (`target` and `enforced` differ
only in how hard the follow-up is, an open decision below).

## What is judged

For every active commitment of a non-terminated contract, inside its period `[start, end]`:

- `planToDate = target * elapsedDays / periodDays` (linear)
- `consumed` = consumption of the commitment scope (the existing `ContractCommitmentConsumptionService`, analytics behind the port)
- `ratio = consumed / planToDate`

The result is a fact (`ratio`, `consumed`, `planToDate`, `projected`, `paceRequired`, `paceActual`), written by a daily worker.

## Reasonable limits (defaults, settings)

- Grace: no judgement before `min(30 days, a quarter of the period)` has passed, so a 40-day commitment is judged from day 10.
- Manager reminder: `ratio < 0.7`. Client and manager reminder: `ratio < 0.5`.
- Unreachable: the pace needed over the remaining time exceeds the actual pace by more than a factor of 2. Actual pace is the last 3
  months for periods over 90 days, the whole elapsed time otherwise. It creates a task for the client manager to decide the contract's
  fate through the external approvals service (limits to zero or termination); nothing is cancelled automatically.
- A reminder repeats at most every 14 days until the ratio recovers.

Projection is the actual pace carried to the end date; a seasonal forecast is a request to the analytics service later.

## Worker

A daily scheduled job selects active commitments in their period, reads consumption (daily slices for periods under 90 days, monthly
otherwise), stores the latest fact on the commitment and sends the notifications through the existing channels; the manager task
goes through Work, like the other tasks. Analytics unavailable or consumption stale: no finding and no reminder, an explicit info
record, never zeros (same fail-open rule as the contract card).

## Tests

Unit: ratio and grace for a 40-day and a 12-month period, year and leap-day boundaries, pace rule. Integration on real Postgres: the
worker is idempotent within the repeat interval, a stale snapshot sends nothing, scope isolation by counterparty.

## Open owner decisions

1. Does `enforced` differ from `target` for follow-up (for example only `enforced` creates the manager task), or are both the same?
2. Freshness bound of the consumption snapshot (6 hours proposed).
3. Does the client reminder go to the storefront notifications only, or also by email?
