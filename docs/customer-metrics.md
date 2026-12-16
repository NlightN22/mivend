> Target architecture: `docs/architecture/spm/`. This document describes the current implementation until the migration slices land;
> where they differ, the architecture set wins for new work.

# Customer balance and turnover metrics (manager portal)

Concept for the figures on the customer card and, later, the dashboard. Issue #320.

## Rules

1. **Balance is always the real net position.** The balance shown for a counterparty in the manager portal is the
   sum of the closing balance of every non-deleted settlement balance row of that counterparty. It never depends on
   whether a contract is imported, linked, marked for deletion or hidden from the customer, on the document types the
   customer may see, or on which documents are displayed. Anything that filters balances (contract scope,
   `customerVisible`, a hidden-contract notice) belongs to the customer portal only. The manager portal may show a
   per-contract breakdown next to the total, never instead of it.
2. **Turnover is real too.** Sales, returns and the figures derived from them come from the whole settlement document
   stream of the counterparty, independent of contracts and of portal orders. A counterparty that never logged in has
   the same figures as one that did.
3. **Every figure carries its computation time** (`computedAt`) and a person can see when it was last recalculated.
4. **A defective record is shown as defective, never hidden.** A trading point without an address or coordinates is
   listed with a "cannot be used by the customer" reason.

## What the card shows today, and why it is wrong

| Tile | Source today | Problem |
| --- | --- | --- |
| Sales last 30 days | Sum of portal orders of the linked portal customer, in the browser | Zero for anyone without a portal account; counts orders, not ERP sales |
| Open orders | Orders of the linked portal customer in a non-terminal state | Same: ERP-created orders of the counterparty are missing |
| Outstanding balance | Proforma invoice outstanding balance | A different quantity (our payment requests), not the ledger position |
| Available credit | Credit limit minus the credit balance from the ERP credit stream | Correct as a credit figure; unrelated to the ledger balance |

## Verified on production data (read-only, 2026-11-12)

- The settlement stream holds about 0.77 million documents (one year) and about 1.0 million entries, for about
  8.5 thousand counterparties; about 23 thousand balance rows, of which about 2.9 thousand have no imported contract.
- On a sample counterparty the sum of **all** balance rows, including contract-less ones, equals the ERP's own
  "current debt" to the kopeck. Showing only linked-contract balances gave a different number. This confirms rule 1.
- Document types already carry a data-driven `category` (sale, return, payment, correction, bonus, supplier, payroll).
  One counterparty is often both buyer and supplier, so supplier and payroll categories must stay out of customer
  turnover. The `correction` category mixes sales corrections and debt corrections; a dedicated per-type flag is
  needed to know which corrections move turnover (decision below).
- Computing on the fly is not yet slow: 30-day sales for the largest counterparty took about 0.4 s cold, the
  company-wide 30-day sales about 0.16 s. It grows with the stream and cannot give dynamics cheaply, so the figures
  are precomputed (below).
- 516 trading points sent by the ERP are not in the database: a point without an address is skipped by the stream
  handler ("deferring create") and the event is still marked applied. This contradicts rule 4.

## Facts from the integration service (2026-11-12)

- The source is an accumulation register, so unposted documents never arrive. Contracts marked for deletion are not
  filtered: their documents flow, and their balance arrives in the key snapshot of every triple with a non-zero balance.
  This is why rule 1 holds.
- A repost keeps the document id and sends a newer `version`; unposting or deleting sends `isDeleted` for the same id.
  There is no separate tombstone for the old date, so a recompute must cover the whole counterparty, not one day.
- Document amounts are signed; there is no base-document link and no "kind of movement" field: the kind is the document
  type only. A returned or corrected sale is tied to an order, if at all, through the order links of the entry.
- There is no per-counterparty aggregate stream (30-day or 12-month turnover, average check, current debt): current debt
  is the sum of the balance rows. Control aggregates could be added later as reconciliation figures.
- All dates are UTC instants; the document date is the ERP's local document time converted to UTC (the exact
  conversion per stream is being confirmed on the ERP side).
- Trading points: about 650 of about 7,300 sent points have an empty address and about 100 carry latitude exactly 90, so
  "incomplete point" is a normal state to show, not an exception.

## Facts from the ERP side (2026-11-12, read from its configuration, not measured on data)

- The balance is read from the settlements register with no filter by organization, contract or deletion mark, so the
  sum of all balance rows is the register balance of the counterparty. Sign: positive means the counterparty owes us
  (a sale adds), negative means we owe the counterparty (a supplier, or a customer's advance or overpayment).
- A sales correction writes both the goods turnover (the sales register, pointing at the corrected sale, or at the
  previous correction) and the settlements. Its amount is the settlements change. The corrected document can be in any
  earlier period; positive corrections exist (price or quantity increase). A debt correction writes settlements only,
  never the sales register. This confirms the `movesTurnover` flag: sales, sales corrections, returns.
- The "reflected in settlements" accounting flag exists only on sales and receipts and is not a posting flag. A document
  counts if it is posted and wrote register movements; unposting sends `isDeleted`. The accounting flags only mark which
  accountings reflect the document.
- The ERP card figures "average monthly sales" come from the sales register by code; "maximum debt" is a manually entered
  counterparty limit, not a computed history maximum; "average check for the year" is not in the configuration code.
  Our own figures are computed from documents. An ERP sales-register turnover for 30 days and 12 months could later be
  sent as a reference value for reconciliation; it is not in the exchange today.
- Trading point coordinates are free-text attributes with no default. Latitude 90 with longitude 99.999999 are entered
  placeholder values: treat such coordinates as invalid. A point without an address is a normal working point, never
  junk.
- The ERP documents carry the base document (a return points at its sale, a correction at the corrected document, with an
  operation kind on corrections), but the exchange does not send it; adding it needs a change in the ERP exchange and in
  the contract, an owner decision. Dates are converted to UTC from the exchange node's zone on the ERP side; day-only
  dates (counterparties) arrive as plain `yyyy-MM-dd` with no zone.
- Planned on the ERP side (not yet built): the balances stream is replaced by balances inside document entries
  (`openingBalance`, `closingBalance`, `balanceAsOf`), the key snapshot stays. The balance rule must be re-checked
  against that change when it lands.

## Metrics

| Metric | Definition |
| --- | --- |
| Balance | Rule 1 |
| Turnover, last 30 days | Sum of entries of the document types flagged as moving turnover (sales, sales corrections, returns), local calendar days, today included |
| Turnover, last 12 months | The same over 12 months |
| Average check | Net turnover divided by the number of ERP sale documents (category `sale`) in the window; corrections and returns add to the amount, never to the count. The card names the unit ("per sales document") |
| Dynamics | Last 30 days against the 30 days before; "new" when the earlier window is empty |
| Open orders | Orders of the counterparty (not only of its portal customer) in a non-terminal state |
| Debt and overdue | Existing FIFO aging read through `counterpartyOverdue` |

## Architecture

Stay in PostgreSQL. A separate analytics system (a column store, a warehouse, search-engine aggregations) adds a
second source of truth, sync lag and double handling of retroactive corrections for a data set that is small for one
instance. Move only when a signal appears: dashboard queries still over 1-2 s after the rollups, analysts needing
free-form slicing, analytic load hurting transactional latency (first step a read replica, then change data capture
into a column store behind the same API), or the fact table growing by orders of magnitude.

- **Rollup table** `counterparty_metrics_daily(counterpartyId, day, sales, returns, saleDocuments, ...)` in the
  business time zone, plus one **totals row** per counterparty (balance, windows, `computedAt`). The card reads one row
  by primary key.
- **Recompute, not increment.** When the settlement apply path changes a counterparty it recomputes that
  counterparty's buckets from the source rows, in the same transaction and under the counterparty lock
  (`docs/concurrency.md`). Reposted, changed-date and backfilled documents are then correct by construction and replays
  are harmless. A bulk import pauses per-event recompute and rebuilds once.
- **Nightly reconcile** rebuilds every counterparty, compares with the live rows, logs mismatches as a health signal and
  compares the computed balance with the ERP's own balance, storing the drift.
- **Fallback** when no row exists yet: compute on demand and store.
- **Company-wide figures** sum the rollup (about counterparties times days rows); a materialized view refreshed every
  few minutes is enough there.
- No trigger-maintained counters, no incremental-view extensions and no time-series extension: delta-only maintenance
  drifts under corrections, and the extra moving parts are not needed at this size.

Sources read for this concept: PostgreSQL manual on materialized views, a vendor comparison of materialized views and
rollup tables (upsert rollups need an explicit strategy for corrections), the time-series guides on late-arriving
data (lookback window plus invalidation, the same idea as recomputing touched buckets), and column-store migration
guides (no hard row threshold; a read replica and rollups first).

## Order of work

1. This document and the balance rule (done).
2. Card: real balance total from the balance rows (with the contract breakdown beside it), orders by counterparty
   (done, version 1 computes live behind a replaceable service).
3. Flag column on `settlement_document_type` (done), rollup tables, recompute in the apply path, backfill, reconcile,
   tests (row-budget and a concurrent-writer test) (pending).
4. Card tiles read the totals row (pending); dynamics and average check already work live in version 1.
5. Trading points: create points without an address and show every defect on the card; backfill the skipped ones by
   replaying the stream (done in code; the replay of the skipped points is an operator step after deploy).
6. Company dashboard on the rollup (pending).

## Decisions (owner, 2026-11-12)

- **Average check is per ERP sale document**, as above.
- **Turnover moves with sales corrections, not with debt corrections.** A sales correction document carries the signed
  change of a sale (on production almost all are negative: about 0.4% of sales in amount; returns are always negative),
  dated by the correction itself, so summing sales, sales corrections and returns gives the net figure. A debt
  correction moves the balance only. The `correction` category cannot tell them apart, hence a boolean flag
  `movesTurnover` on `settlement_document_type`, edited as data. To verify before building: how the ERP books a
  correction that changes the quantity of a sale from an earlier period (the amount lands in the correction's own
  period, which is the accepted rule).
- **Business time zone = the server's `TZ`.** Production already sets `TZ` for the server containers (the database
  session stays UTC); no second variable is added. The ERP sends every document date as a UTC instant, so no
  per-document zone is needed. The application computes day boundaries in the process zone, passes UTC instants to
  SQL, and buckets the daily rollup by the same zone name read from the runtime (`Intl`). Changing `TZ` later
  requires rebuilding the rollup, which the nightly reconcile detects. This replaces the "no business timezone is
  configured" note in `docs/payments.md` for the metrics (that note concerns printed dates and stays as is).
- Still open: whether the card also shows supplier-side turnover (default: no).

## Partner finance (#507)

Admin query `partnerFinance(partnerId)` (`ReadPartners` and `ReadCounterpartyCredit`, no new right) feeds the Finance tab of
the partner card in the manager portal: partner totals and the per-counterparty table come from one batched read.

- **Source.** Only the ledger (settlement) data, through the manager card's SQL (`DEBT_BY_CUSTOMER_SQL`,
  `AGING_BUCKETS_SQL`); nothing is recomputed from orders. `CounterpartyFinanceService` (plugin settlement) reads a set of
  counterparties; `PartnerFinanceService` (plugin partners) resolves the set.
- **Set.** The open links of the partner to the counterparties the caller may see (counterparty visibility and reporting
  hierarchy as everywhere). A hidden counterparty is never read or counted; the total is therefore a sum over the visible
  ones, not over all of them; the panel does not say that some are hidden. More than 500 counterparties fails with `QUERY_TOO_LARGE` instead of truncating.
- **Definitions.** Balance is the signed ledger balance (positive = the counterparty owes us). Debt = the positive balance,
  taken per counterparty, so one counterparty's overpayment never offsets another's debt. Used = debt in the limit
  currency. Overdue is capped at the balance per contract (same as `counterpartyOverdue`); the aging buckets are the open
  amount by due date (not due, 1-30, 31-60, over 60 days).
- **Limits.** Partner limit is the partner credit limit (`Partner.creditLimitAmount`); available = limit - used (negative
  when exceeded). The counterparty limit is its own `creditLimit`; contract-level caps stay on the counterparty card. The
  limit currency is the channel default currency. The exposure composition of ADR-008 (open orders, concurrent orders) is
  not applied: used is what the ledger says.
- **Currencies.** Never summed across currencies: `currencies` lists balance, debt, overdue and aging per currency; only the
  limit currency is judged against the limit. A counterparty's other currencies are shown beside its row.
- **Unknown, not zero.** A counterparty with no balance row has `hasData = false`, is counted in
  `counterpartiesWithoutData` and is not in the totals; the panel says so. Without any ledger data `usedMinor` and
  `availableMinor` are null (shown as unknown).
- **No credit.** An empty or zero partner limit is a prepayment partner: no usage bar, the badge "No credit (prepayment)".
- **Data date.** `dataAsOf` is the oldest ledger update among the counterparties with data; the panel shows it and warns
  when it is older than two days.
