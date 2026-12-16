# Rebate settlement lines and recovery

Rules are in ADR-010 "Settlement lines and returns after a payout"; this is how they run (#501).

- **Lines.** One line per ERP document and product (`rebate_settlement_line`, unique by settlement, document, product). A line holds the document type (`sale` or `return`), number and date, the realization a return names, the quantity (3 digits), the net base and the rebate share. The share is spread by absolute base, the remainder to the largest line, and re-spread after an adjustment or a recalculation. A set holds at most 100 000 lines; the card reads them by `rebateSettlementLines(uuid, take, skip)` (server paging, `take` at most 200) under the same hierarchy visibility as the settlement (`ReadRebate` plus `RebateVisibilityService`).
- **Kind.** `regular` pays; `recovery` is a negative settlement linked to its original (`linkedSettlement`), created once per original and version under the aggregate lock. It is not adjusted or recalculated (`RECOVERY_FIXED`). It needs no approval (owner decision): it is created already `confirmed`, no approval request (Work `rebate.settlement`) is filed, and the log records "created automatically, no approval". The creation publishes the same confirmed event as an approved regular settlement, so it goes to the ERP as outbound type `recovery` (lines chunks, recipient recheck and the resend of a rejected one stay). A draft or submitted recovery no longer exists; the manager card shows no review action for it. The client list shows regular ones only.
- **`settledBefore`** of a later settlement is the signed sum of all settlements, recoveries included.
- **ERP.** `lines` chunks (at most 2000) go before the header (`ready` or `recovery`); a resend repeats the whole last set. The sender rechecks `recipientLeftPartner` right before sending, so a recipient who left gives a recorded skip. event-contracts 0.125.0 is pinned.
- **Assortment.** The same recovery, one rule changed: the period is recalculated without the returned goods. Returns count only when they name a realization inside the settled period (not the whole agreement). Each item bought in the period (`boughtItems`) stays bought when its net quantity over the period lines (`ListSalesLines` per item, inside the document scope) plus the returned quantity of its products is above zero; if fewer than `target` items stay, the scale is empty and the period is worth nothing, otherwise the same rate applies to the base less the returned base. The due amount is capped by the limit left after the other periods. The recalculated due goes through the overlap policy like the paid one, for every metric. The recovery withholds the due amount minus the settlement and its earlier recoveries (so a lost condition withholds the whole rebate of the period) and stores the recalculated `assortment` counts. An unknown quantity or source creates nothing.
- **Dependency.** Lines come from analytics `ListSalesLines` v0.30.0 or higher (service-contracts pin of analytics stays v0.28.0 on purpose). Until it answers, a regular settlement waits ("waits" in the log) and nothing is created; a recovery is not created either.
- **Reads.** The slow analytics reads of a recovery run before the lock; under the lock the latest confirmed original is re-read and the prefetched returns are used only if it is the same one (otherwise the next run decides). Creating a regular settlement still reads its sale lines under the lock, as the amount and the lines must come from one state.

Known limitations:

- An assortment agreement is recovered for its latest confirmed settlement only: a return that names goods of an earlier period does not withhold that period's rebate.
- A growth agreement has no recovery: its interval is judged alone against its own fixed base, not by a net base of the whole agreement. A return after the base is fixed does not change the settled interval; it is corrected only by an explicit recalculation.
- A late return dated inside an already settled period is not a recovery: the recalculation uses the stored net base, and the next settlement does not see it either.
- A return without `baseDocumentId` is not recovered (its realization is unknown).
- Rows with an unknown amount (`amount_unknown`) are skipped, as the turnover skips them.
- At most 300 000 return rows (60 pages of 5000) are read; above that the result is unknown and nothing is created.
- A return naming several realizations of one product is merged into one line that keeps the largest part's realization.
- `linkedErpDocumentNumber` and date are not sent.
- `recover()` runs on every run for every agreement with a confirmed regular settlement, with no horizon, and calls `ListSalesLines` each time; a horizon was not added because returns can come long after a payout.
- The "no new return lines explain the amount" warning is logged once per original and version per process.

