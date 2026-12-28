# Tracking commitment fulfilment (#469)

A commitment is a minimum: the client signs up to buy a volume or an amount by a fixed end date, and exceeding it is good. The risk
is a shortfall. Orders are never judged against a commitment, there is no order check and no hold. A daily worker judges every live
commitment (package `packages/plugins/commitment-tracking`, central instance only). `target` and `enforced` are followed up
identically: the mode is stored and shown, it changes nothing here.

## What is judged

For every active commitment of a non-terminated contract, inside its period `[start, end]`:

- `planToDate = target * elapsedDays / periodDays` (linear)
- `consumed` = consumption of the commitment scope (the existing `ContractCommitmentConsumptionService`, analytics behind the port)
- `ratio = consumed / planToDate`

The result is a fact (`ratio`, `consumed`, `planToDate`, `projected`, `paceRequired`, `paceActual`), written by a daily worker.

## Weight commitments

Kind `weight` is kilograms of shipped sales net of returns over the commitment scope and period. The percent of the target is
over the whole period. The figures come from `SalesLinesService.ListSalesLines` (`weight_kg`), not from the turnover slices;
those lines carry no contract, so a contract commitment keeps only the documents the ERP mirror (`erp_sales_document`) puts
under that contract. Not counted and shown as `leftOut` (never silently): rows of goods without a unit weight, with their
money, and documents the mirror does not hold yet. A partner commitment counts all documents of its counterparties.

## Reasonable limits (defaults, settings)

- Grace: no judgement before `min(30 days, a quarter of the period)` has passed, so a 40-day commitment is judged from day 10.
- Manager reminder: `ratio < 0.7`. Client and manager reminder: `ratio < 0.5`.
- Unreachable: the pace needed over the remaining time exceeds the actual pace by more than a factor of 2. Actual pace is the last 3
  months for periods over 90 days, the whole elapsed time otherwise. It asks the client manager to decide the contract's fate through
  the external approvals service (limits to zero or termination); nothing is cancelled automatically.
- A reminder repeats at most every 14 days until the ratio recovers.

Projection is the actual pace carried to the end date; a seasonal forecast is a request to the analytics service later.

## Worker

The scheduled task `commitment-shortfall` runs daily at 05:30 on the central instance. It selects active commitments of
non-terminated contracts and active counterparties whose effective period contains today (local business day), reads consumption
through the existing `ContractCommitmentConsumptionService` and `ContractConsumptionPort` (analytics behind the port), judges each
commitment with the pure module `commitment-evaluation.ts` and stores the latest fact in `contract_commitment_fact` (one row per
commitment: `state`, `unreachable`, `ratio`, `consumed`, `planToDate`, `projected`, `paceRequired`, `paceActual`, `evaluatedAt`,
`lastReminderAt`, `lastDecisionNoticeAt`).

- States: `GRACE`, `ON_TRACK`, `BEHIND` (ratio below 0.7), `CRITICAL` (below 0.5); `UNAVAILABLE` and `STALE` are the fail-open
  records below. `unreachable` is a separate flag.
- Pace: for periods over 90 days the actual pace is read over a trailing 90-day window (a second port call per commitment, clipped
  to the period start); for shorter periods it is consumed over elapsed days. The analytics adapter reads with granularity `NONE`, so
  the "daily or monthly slices" of the first design are these two windows.
- Reminders (notification system, one row per recipient, source id `<commitment number>:<day>`):
  `contract-commitment-shortfall` to the manager when `BEHIND` or `CRITICAL`; `contract-commitment-shortfall-client` to the
  counterparty's live portal logins when `CRITICAL` only, as a storefront notification, no email. The manager is the counterparty's
  assigned administrator, else the nearest heads of its ERP manager (`ReportingHierarchyService.heads`). Both share `lastReminderAt`
  and repeat at most every 14 days while the ratio stays below the thresholds.
- Unreachable (required pace above twice the actual pace, target not yet met, past the grace): the manager gets the notification (kept next to the Work task)
  `contract-commitment-unreachable` (decision needed: limits to zero or termination through the external approvals service),
  at most every 14 days (`lastDecisionNoticeAt`). Nothing is cancelled, limited or approved automatically.
- Decision task: the unreachable commitment also gets a Work action task of the kind `contract.commitment-decision` (Work contract
  6.13.0) for the client manager, published by `packages/plugins/external-approvals/src/commitment-decision` (planner every minute,
  sender every 15 s, the plan review outbox pattern: table `external_commitment_decision_task`, claim, HTTP call without a lock, record).
  `businessKey` is the commitment uuid (a later manager gets `<uuid>:<n>`), the assignee is the counterparty's assigned administrator's
  ERP id, else its `managerErpId`; the payload carries the fact figures, ru and en title and summary, and `decisionFormUrl`
  (`/contracts/<contract id>/commitments/<commitment id>/decision` of the manager portal). One task per commitment and manager:
  publishing twice has one external effect (the idempotency key is the business key and revision); a failed send stays queued and is
  retried, then re-queued by the planner, and the failed count shows in the approvals health. Escalation after the plan review period is Work's job.
- The decision: the manager portal page records one of `limits-zeroed`, `terminated`, `kept` (kept needs a reason) with the mutation
  `decideCommitment` (`ManageContracts`, visible counterparties only, under the lock `commitment-fact:<id>`) in
  `contract_commitment_fact.decisionResolution/decisionReason/decidedAt/decidedByUserId`. The same decision twice is idempotent, another
  one is refused, only an `unreachable` fact can be decided. The planner then closes the task (higher revision, `closed: true`, the
  resolution and reason); a commitment that stops being unreachable (or whose contract ends) closes its task without a resolution and
  is not reopened for the same manager. mivend zeroes no limit and terminates no contract itself: the page links the existing
  "Request limit change" and the termination goes through the ERP. The `action-task.closed` event marks the row closed (done in Work).
- Monthly cut-offs (#538): every run upserts one row per commitment and calendar month in `contract_commitment_cutoff`
  (`month`, `cutoffDate`, `state`, `ratio`, `consumed`, `planToDate`, `projected`); a month that has passed is never rewritten, so
  its row is the last judgement made in that month. A run that could not read the source (`UNAVAILABLE`, `STALE`) writes none.
- Forecast (#538): `projected / target` (the actual pace carried to the end date) is stored on the fact as `forecastRatio` at every
  run. Once, in the last 7 days of the period (`FORECAST_DAYS`), for a judged commitment with a forecast below 1, the manager gets
  `contract-commitment-forecast` and the counterparty's portal logins `contract-commitment-forecast-client` (message
  `<number>|<percent of the target>|<counterparty>|<end date>`, stamp `lastForecastNoticeAt`, same lock and transaction as the other
  notices, a failed delivery is not stamped). The warning is a notification; a Work task kind for it is a follow-up if the owner asks.
  Nothing is cancelled automatically. A warning that reached the manager but failed for the customer is stamped and not retried for the customer (the same as the reminders).
- Concurrency: the stamps are read and written under the advisory lock `commitment-fact:<commitment id>`; the notifications are
  written in the same transaction, so two parallel runs or a retry after a failed delivery never send twice or stamp an unsent reminder.
- Fail open: analytics unavailable (`ContractConsumptionUnavailableError`) or a consumption snapshot older than 6 hours sets the
  fact state `UNAVAILABLE` / `STALE` and logs a warning, keeps the last figures, sends no reminder and no notice, never zeros. The
  port reports the snapshot time through the optional `snapshotAt` of `ConsumptionSource`; the analytics adapter has no such time
  in its answer yet and reports none, so today `STALE` is never produced against real analytics; only `UNAVAILABLE` is. The check is enforced as soon as the source reports a time (a request to the analytics service).
- Notification types are registered at start and enabled by the migration `ContractCommitmentFact1791804900000`; the manager and
  storefront portals word the notices in ru and en from the stored `<number>|<percent>|<counterparty>` message.

## Reading the facts

- `ContractCommitment.fulfilment` (admin API, needs `ReadCounterparty`): `state`, `unreachable`, `ratio`, `consumed`, `planToDate`,
  `projected`, `evaluatedAt` of the latest fact, batched per request; null until the worker has judged the commitment. The manager
  contract card shows the state badge, the percent of the plan to date and the evaluation date; `UNAVAILABLE` and `STALE` read as
  "no data" and never as 0%, a commitment without a fact as "not evaluated yet".
- `commitmentShortfallSummary(counterpartyIds)` and the exported `CommitmentShortfallSummaryService.summarize(ctx, counterpartyIds)`
  (`commitment-shortfall-summary.service.ts`) return one row per visible counterparty that has a live commitment:
  `{ counterpartyId, worstState, worstRatio, counts: { grace, onTrack, behind, critical, unreachable, unknown }, evaluatedAt }`.
  Live means an active commitment of a non-terminated contract and an active counterparty, whose period contains today. One SQL
  aggregate, at most 200 ids (`QUERY_TOO_LARGE` above), a counterparty outside the caller's scope is absent.
- Roll-up: `worstState` is `CRITICAL > BEHIND > UNKNOWN > ON_TRACK > GRACE`. `UNAVAILABLE`, `STALE` and a commitment without a fact
  are `UNKNOWN` (never `ON_TRACK`). `unreachable` counts judged commitments (`ON_TRACK`, `BEHIND`, `CRITICAL`) with the flag, on
  top of their own state count. `worstRatio` is the lowest ratio among judged commitments (null if none), `evaluatedAt` the oldest.
- `partnerCommitmentSummaries(partnerIds)` (partners plugin, needs `ReadPartners` and `ReadCounterparty`, at most 50 ids) rolls the
  counterparty summaries up per partner over its open, visible counterparties: worst state by the same order, lowest ratio, summed
  counts, oldest evaluation, the worst counterparty (for the card link), and coverage (`counterpartiesWithCommitments` of
  `counterpartiesVisible`, `partiallyVisible` when the caller cannot see every open counterparty). A partner outside the caller's
  scope or without a live commitment is absent. The manager portal shows it as the "Purchase commitments" block on the partner
  Finance tab and as the "Commitments" column of the partners list, both only with `ReadCounterparty`.
  Bounds: the aggregate reads at most `LINKS_CEILING` = 10,000 open visible links and calls `summarize` in sequential batches of 200
  counterparties; above the ceiling it fails closed with `QUERY_TOO_LARGE` (the Commitments column then shows "could not load").
  Inactive counterparties are visible to a caller with the scope and count on both sides of `partiallyVisible`; counterparties are never deleted.

## Tests

Unit (`commitment-evaluation.test.ts`): ratio and grace for a 40-day and a 12-month period, year and leap-day boundaries, trailing
window, pace and unreachable rule, repeat interval, snapshot age. Integration on real Postgres (`commitment-shortfall.int.test.ts`):
levels and recipients, client reminder only below 0.5, scope isolation by counterparty, manager fallback up the hierarchy,
idempotence within 14 days and the repeat after, parallel runs, failed delivery not stamped, stale snapshot, analytics failure,
terminated contract, inactive commitment and out-of-period skipped. The summary has its own unit test of the roll-up
(`commitment-rollup.test.ts`) and an integration test (`commitment-summary.int.test.ts`: many counterparties, scope absence, UNKNOWN, oldest
evaluation, ignored rows, the 200-id bound); the field and query masking is in `make test-access`. Analytics and the notification store are the doubles.

## Owner decisions (2026-12-11)

1. `enforced` does not differ from `target`: both modes are followed up identically.
2. The consumption snapshot is fresh for 6 hours; older, or analytics unavailable, produces no reminder and no task, only the info record.
3. The client reminder goes only as a storefront notification, no email.
