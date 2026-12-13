# Rebate agreements (#484, ADR-010 stage 2a)

An individual rebate agreement of a partner: a rebate for a result, accrued from shipped sales and settled by period.
The design is `docs/architecture/spm/adr-010-commercial-terms.md` ("Rebate agreement", "Rebate settlement"). Code:
`packages/plugins/rebate`. Migration: `1791805600000-rebate-agreement`. The ERP retro-bonus mirror
(`packages/plugins/retro-bonus`) stays read-only until the last ERP program ends.

| Part | Status |
| --- | --- |
| Template catalog (`rebate-turnover` v1, seeded by code, published versions immutable) | implemented |
| Agreement draft, validation against the template, lifecycle (draft, checking, approval, active, suspended, ended) | implemented, admin API |
| Scale: the rate of the highest step reached applies to the whole turnover | implemented |
| Accrual slices, twice a week, reversal for a return, unknown fact is never zero | implemented |
| Settlement per period, number from a sequence, one per agreement and period | implemented |
| Turnover from analytics by the dated partner-counterparty link | implemented (`RebateTurnoverAdapter`) |
| Approval kind `rebate.agreement` in Work | requested from Work (contract 6.19.0); not wired |
| `RebateSettlementReady` event to the Integration Service | contract written in `event-contracts` 0.122.0, not published |
| Real rebate reserve in the floor (`RebateReserveProvider`) | planned: needs the partner of the order and a fail-closed policy |
| Progress, client view, partner card block, registers with the shared list engine | planned |
| Volume metric, progressive scale, payment condition | later |

## Model

- `rebate_template`: key + version, allowed metrics and settlement intervals as data (`definition`), status. A change is a new version.
- `rebate_agreement`: the partner owns it. Terms: currency, period, settlement interval, metric, scale, optional limit
  (null = explicitly none), goal (a linked contract commitment or a figure, never both). Only a draft is edited in
  place; a significant change later is a new version with a new approval.
- `rebate_accrual_slice`: one row per run that changed the accrual; unique by agreement, version, slice and kind.
- `rebate_settlement`: unique by agreement and period; carries base, rate, what earlier settlements paid, amount, ERP transfer status.

Money is whole minor units. Numbers (agreement, settlement) are digits only from the sequences
`mivend_number_seq_rebate_agreement` and `mivend_number_seq_rebate_settlement`.

## Accrual

Recognition of turnover: shipped net of returns without VAT, as commitments do. Per run the cumulative accrual
(rate of the reached step on the whole cumulative turnover, capped by the limit) is recomputed and only the difference
against what is already booked is written: a repeat run adds nothing, reaching a step revalues earlier accruals, a
return that drops the turnover books a negative row that points at the accrual it corrects. A run for the same day with
changed data is picked up by the next day's slice (the slice key is unique). The whole run holds the agreement lock
(`rebate-agreement:<uuid>`), reads under it, and a failing agreement never stops the others.

The fact comes through `RebateFactPort`; the analytics plugin registers `RebateTurnoverAdapter`, which asks the sales
analytics for each counterparty only for the dates it belonged to the partner. More than 1000 links or an analytics
failure is unknown (the run reports `unknown`), never zero. Known limit: the data date of the fact is the time of the
read until analytics exposes its snapshot date.

## Settlement

A scheduled run (twice a week, central only) settles every period that ended: the unsettled slices up to the period end
are summed; an amount of zero or below creates nothing; the unique period key makes a repeat or a parallel run a no-op.

## Rights

`ReadRebate` and `ManageRebateAgreement`, granted to the general director from release 1.1.175. The approval itself
belongs to the external approvals service. Not yet built: narrowing a manager to the partners of their reporting
subtree.
