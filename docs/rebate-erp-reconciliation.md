# Rebate settlement reconciliation with the ERP

Lets mivend and finance see drift between the settlements mivend handed to the ERP and what the ERP side answered.
Read only. No flow waits for, requires or reacts to an answer: the ERP acceptance may not exist, a missing answer is
only listed (`docs/rebate.md` "Settlement approval": nothing waits for the ERP).

## What is read

Every `confirmed` settlement the ERP is meant to get (regular with a positive amount, recovery with a negative one),
with the last header (`ready` or `recovery`) of `mivend.rebate-settlement.commands.v1` from the outbox and the last
processed answer of `erp.rebate-settlement.events.v1` from the inbox. The ERP answers carry the settlement uuid and the
version only, so amounts are compared only on mivend's side (sent against current).

States: `notSent` (nothing published; includes queued and failed sends), `blocked` (recipient left the partner, as the
sender's recorded skip), `sent` (published, no answer), `accepted`, `posted`, `rejected`. A resend sets a rejected
settlement back to `notSent`, then `sent`.

Differences (`rebateErpAnomalies`, one row per settlement and kind):

| Kind | Rule |
| --- | --- |
| `unanswered` | `sent` for at least `REBATE_ERP_UNANSWERED_DAYS` (default 14) days; informational |
| `rejected` | the ERP rejected it and it was not sent again; the row has the existing resend action |
| `versionMismatch` | the last answer is about another version than the last header sent |
| `amountChanged` | the amount of the last header differs from the settlement's current amount |
| `duplicate` | the same settlement and version was sent with different amounts |

`versionMismatch` reads the inbox `version` column, which survives payload retention.

## Surfaces

`rebateErpSummary` (counts and sums per month the period ends, kind, currency and state, oldest sent date, age of the
oldest unanswered) and `rebateErpAnomalies` (server paged) in the admin API, block "ERP exchange" under the settlements
registry. Right `ReadRebate`, the same ownership switch and reporting-hierarchy visibility as the registry
(`RebateVisibilityService`); the resend button needs `ReviewRebateSettlement` as on the settlement card. No new right.
Facts are read in one bounded query (20 000 settlements, then `QUERY_TOO_LARGE`); the outbox lookup by settlement uses
the expression index `IDX_integration_outbox_rebate_settlement` (migration only).

## No producer endpoint

The reconciliation-system pattern gives a source of truth a count and diff endpoint so consumers compare against it.
mivend is the source of these commands, but no other system compares against mivend over REST for any outbound
command stream (orders, counterparties, trading points), and the Integration Service already holds every command for 30
days on the topic and answers by key. A producer endpoint is therefore not built; it can be added as a new entity type
`rebate-settlement` (count and filtered `uuid`+`version` diff) when the Integration Service asks for it.

## Limits

- Amounts the ERP booked are not known until its answer carries them (events hold uuid and version only).
- A rejected-then-resent settlement is not marked as resent in the list; it leaves the list because its state changes.
