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
| Approval kind `rebate.agreement` in Work | body and thresholds agreed with Work (contract 6.19.0, two levels by concession estimate and top rate); send and receive not wired until Work releases |
| `ready` event to the Integration Service (`mivend.rebate-settlement.commands.v1`) | implemented: queued through the outbox when a settlement is approved (see "Settlement approval"), one event per settlement (skipped with a reason when the organization or the counterparties are ambiguous), re-published while not sent; contract `event-contracts` 0.122.0 published; topic and ACL wait for the owner |
| Facts back (`erp.rebate-settlement.events.v1`: accepted, rejected, posted) | implemented: inbox stream `rebate-settlement` (see "Facts back"); contract 0.123.0; topic and ACL wait for the owner |
| Real rebate reserve in the floor (`RebateReserveProvider`) | planned: needs the partner of the order and a fail-closed policy |
| Settlement approval in the approvals service, with adjustment and recalculation and the mine / department / all switch of the registries | implemented |
| Progress, client view, partner card block, registers with the shared list engine | planned |
| Mass rebate program (#486): data model, admin API, manager joining, progress, accrual and settlement of participations | implemented (section "Mass programs"); submit for approval sends `rebate.program` to the approvals service |
| Volume metric, progressive scale, payment condition | later |

## Model

- `rebate_template` holds the mechanism templates (see "Mechanism templates" below); rebate documents read `definition` of a published row.
- `rebate_agreement`: the partner owns it. Terms: currency, period, settlement interval, metric, scale, optional limit
  (null = explicitly none), goal (a linked contract commitment or a figure, never both). Only a draft is edited in
  place; a significant change later is a new version with a new approval.
- `rebate_accrual_slice`: one row per run that changed the accrual; unique by agreement, version, slice and kind.
- `rebate_settlement`: unique by agreement and period; carries base, rate, what earlier settlements paid, amount, review status, adjustments, ERP transfer status.
- `rebate_settlement_adjustment`: one row per manual correction before confirmation.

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

## Settlement approval

A new settlement is `created`. `ReviewRebateSettlement` (no separate financier role: the partner's manager first, every
superior in the reporting hierarchy, the general director and the superadmin hold it) prepares it: `adjust` (signed manual correction with a reason, rows are only added), `recalculate` from current
facts, then `submit` (status `approval`). The decision is taken only in the approvals service (`rebate.settlement`,
Work 6.28.0; the approver roles are a routing rule of Work): approved makes it `confirmed` (final), rejected makes it
`returned` with the approver's comment; after rework it is submitted again with a higher version. mivend has no confirm
button. A total of zero cannot be submitted
(`NOTHING_PAYABLE`). Only the approval sends the `ready` event (and a resend of a refused one, see "Facts back"); a confirmed settlement whose event was
lost is published again by the scheduled run.

- Nothing waits for the ERP: approval, sending, period close and the next calculation ignore the transfer
  status, which is only displayed when the ERP answers.
- Every action holds the lock the calculation holds, reads under it, and carries the `revision` the financier saw
  (`STALE` otherwise). A settlement on approval is not changed; a repeated or other-version result is ignored.
- `amount` of the settlement stays the calculated figure and is the baseline of the next period; adjustments are kept
  in `adjustmentAmount`, so a later period never undoes them. Payable is the sum of both, never below zero, and it
  counts against the agreement limit and the program budget.
- `recalculate` works only on the latest period (a later one already counts on the amount) and only while the terms
  are of the same version. A returned settlement may be submitted again after its correction.
- The event's `settledBefore` is the baseline without adjustments.
- Every action is an entity save, so it is in the change journal.

## Settlement lines and recovery

Rules are in ADR-010 "Settlement lines and returns after a payout"; this is how they run (#501).

- **Lines.** One line per ERP document and product (`rebate_settlement_line`, unique by settlement, document, product). A line holds the document type (`sale` or `return`), number and date, the realization a return names, the quantity (3 digits), the net base and the rebate share. The share is spread by absolute base, the remainder to the largest line, and re-spread after an adjustment or a recalculation. A set holds at most 100 000 lines; the card reads them by `rebateSettlementLines(uuid, take, skip)` (server paging, `take` at most 200) under the same hierarchy visibility as the settlement (`ReadRebate` plus `RebateVisibilityService`).
- **Kind.** `regular` pays; `recovery` is a negative settlement linked to its original (`linkedSettlement`), created once per original and version under the aggregate lock. It is not adjusted or recalculated (`RECOVERY_FIXED`); it goes through the same approval. The client list shows regular ones only.
- **`settledBefore`** of a later settlement is the signed sum of all settlements, recoveries included.
- **ERP.** `lines` chunks (at most 2000) go before the header (`ready` or `recovery`); a resend repeats the whole last set. The sender rechecks `recipientLeftPartner` right before sending, so a recipient who left gives a recorded skip. event-contracts 0.125.0 is pinned.
- **Dependency.** Lines come from analytics `ListSalesLines` v0.30.0 or higher (service-contracts pin of analytics stays v0.28.0 on purpose). Until it answers, a regular settlement waits ("waits" in the log) and nothing is created; a recovery is not created either.
- **Reads.** The slow analytics reads of a recovery run before the lock; under the lock the latest confirmed original is re-read and the prefetched returns are used only if it is the same one (otherwise the next run decides). Creating a regular settlement still reads its sale lines under the lock, as the amount and the lines must come from one state.

Known limitations:

- A late return dated inside an already settled period is not a recovery: the recalculation uses the stored net base, and the next settlement does not see it either.
- A return without `baseDocumentId` is not recovered (its realization is unknown).
- Rows with an unknown amount (`amount_unknown`) are skipped, as the turnover skips them.
- At most 300 000 return rows (60 pages of 5000) are read; above that the result is unknown and nothing is created.
- A return naming several realizations of one product is merged into one line that keeps the largest part's realization.
- `linkedErpDocumentNumber` and date are not sent.
- `recover()` runs on every run for every agreement with a confirmed regular settlement, with no horizon, and calls `ListSalesLines` each time; a horizon was not added because returns can come long after a payout.
- The "no new return lines explain the amount" warning is logged once per original and version per process.

## Registry switch

`ownership` = `mine` | `team` | `all` on the registry queries, ANDed to the user's filter through the shared engine, so
it only narrows. The responsible is the derived partner owner (agreements, settlements), the initiator (special terms,
marketing activities) or the drafter (mass programs); `team` is the caller with every subordinate of the reporting
hierarchy. Records without a responsible show only under `all`.

## Facts back

Topic `erp.rebate-settlement.events.v1` is a JSON union (Confluent framing, key = settlement uuid, `type` also in the header).
The consumer decodes it in `rebate-settlement-message.ts` into inbox stream `rebate-settlement` (entity = settlement uuid,
dedup by `eventId`); `RebateSettlementHandler` hands the fact to `RebateTransferStatusService`, which keeps the status
monotonic under the settlement lock. An unknown settlement and a stale or repeated fact are processed no-ops; an unlisted
`type` is skipped; a malformed message is dead-lettered like any other stream.

**Resend of a refused settlement.** `resendRebateSettlement` (`ReviewRebateSettlement`, the button "Send to the ERP
again" on the settlement page) works only on a `confirmed` settlement the ERP `rejected` (`NOT_REJECTED` otherwise). It
queues a copy of the last sent `ready` event through the outbox: same data, uuid and version, new `eventId`; nothing is
rebuilt, so the recipient and every figure stay as the ERP first saw them. The settlement returns to `not_sent`, so the
answer about the new delivery (`accepted` included) applies; `posted` stays final. It runs under the lock of the
incoming facts, so a double click queues one event. Changing the recipient or other data before a resend is not built
(owner decision pending).

## Rights

Each role of ADR-010 has its own right (actions, not roles; roles are data edited in the admin UI):

| Right | Opens | Default roles |
| --- | --- | --- |
| `ReadRebate` | rebate reads and registries; whatever names a partner also needs `ReadPartners` | general director, marketer, department head, manager |
| `ManageRebateAgreement` | individual agreements | general director |
| `ManageRebateProgram` | mass programs, joining and leaving | general director, marketer |
| `ReviewRebateSettlement` | prepare and submit a settlement for approval, send a refused one to the ERP again | general director, department head, manager |
| `ManageMarketingActivity` | marketing activities (creating one also files a grant request, so `RequestDiscountGrantApproval` is needed too) | general director, manager, marketer |
| `ManageCommercialScope` | applicability scopes and the slice catalogue | general director, marketer |
| `ManageCommercialSettings` | create, publish and retire compatibility rules, limits and mechanism templates; no approval step | general director (superadmin holds every right) |

The marketer works without clients (owner, 2026-12-14): no `ReadCounterparty`, `ReadCounterpartyCredit` or
`ReadPartners`, data scope `own`. It works company-wide without a branch, so it holds `ReadAllCustomerPriceTypes`
(customer price types only, never confidential ones). Without `ReadPartners` the agreement and settlement registries and cards, the partner
card rebate block, participant lists, per-partner progress and joining or leaving a program are refused; a program shows
`participantCount` only. Programs, their drafts, approval, suspension and end stay with `ManageRebateProgram`.

The role `marketer` is created by bootstrap when missing; the rights
added to existing roles are delivered by the 1.1.181 release grants. A custom role that created marketing activities
with `RequestDiscountGrantApproval` alone needs `ManageMarketingActivity` added by an administrator. The approval itself
belongs to the external approvals service: `submitRebateAgreement` (draft, checking, approval in one transaction) queues a
`rebate.agreement` request (outbox `external_rebate_agreement_approval_request`, unique agreement uuid + version). Approved
makes the agreement active; rejected, returned and cancelled return it to a draft as the next version, with the comment kept
on the outbox row; a result for another version is ignored. Owner decision 2026-12-15, not built yet: the manager of a partner and any
superior head in the reporting hierarchy prepare and send settlements for approval; narrowing a manager to the partners of their
reporting subtree is part of it.

## Registries (#488)

The manager portal section "Commercial terms" (`/commercial-terms`, pages listed in `api/commercialTerms.ts`) holds the
registries over all partners: `rebateAgreements(options)` and `rebateSettlementsRegister(options)`, both on the shared list
filter engine (`rebate-register-query.ts`; the order comes from `listSortSql`) behind `ReadRebate`.

Agreement columns: rate and step come from the latest slice (a reversal too) of the current version; "expected rebate" is
the sum of that version's slices (accrued to date, before settlements); the goal is the typed figure or the linked
commitment's target; fulfilment is turnover against the typed figure, or the commitment's consumed against its target
(unknown while its state is unavailable or stale); the responsible is the derived partner owner (`partnerOwnerSql`).
A figure without a source is unknown, never zero. Known limit: a run that adds no money (limit reached) writes no
slice, so turnover and fulfilment against a typed figure can lag.

Settlement columns: source (the agreement or the mass program, with a link to its page), turnover base (start of the
agreement or program period to period end), rebate amount and ERP transfer status. The review status is a column and a filter; the amount shown is the calculation plus its adjustments.
`take` is clamped, `totalItems` stops at the capped-count ceiling (`totalItemsCapped`). An agreement row opens the agreement page
(`/commercial-terms/rebate-agreements/:uuid`; a new one is `/new`, with `partner` and `partnerId` when the partner card
starts it), a settlement row the settlement page (`/commercial-terms/rebate-settlements/:uuid`, read by `rebateSettlement`).

## Source of truth of the amount

mivend computes the amount (owner, 2026-12-13). The ERP does not recalculate an agreement of this kind; how the posting
is shaped in the ERP (a separate document, a debt correction with a kind, lines) is for the Integration Service and the
ERP side to design on top of the event. `amount` of a settlement = the agreement's accrual up to `periodTo` minus what
earlier settlements paid, always above zero; a return after a settlement lowers the next one and never edits a sent one. This is a known gap when no next settlement follows; a settlement now carries its lines and a return of settled goods after a payout is withheld by a recovery ("Settlement lines and recovery").

## Rules fixed after the audit

- **Overlap.** Two agreements of one partner with the same metric may not overlap in time while one is in approval, active
  or suspended: filing (and approval) is refused with `OVERLAP`, under the partner lock `rebate-partner:<uuid>` taken before
  the agreement lock. Otherwise both would accrue on the whole turnover.
- **Settlement tail.** Before a period is settled the accrual runs up to the period end, so the last days are included; an
  unknown fact settles nothing and the next run tries again. An ended or suspended agreement is not accrued further.
- **Same-day repeat.** A second correction on the same day waits for the next run (the slice key is unique per day).
- **Concession estimate for approval.** Goal only: top rate times the goal; limit only: the limit; both: the smaller; neither: unknown (null).
- **Rights.** The rebate rights (table "Rights") are not narrowed to a partner
  or a reporting subtree; the narrowing waits for the owner's decision on who may file for which partners.
- **Failures.** An agreement whose accrual throws is logged with its uuid and counted as `failed` in the run result, never as unknown.
- **A skipped period shifts the next one.** When the fact is unknown at the end of a period, that period is not settled; the next period's amount (accrual to its end minus what was paid) then includes the skipped period's money, and the skipped period later computes to zero or below and is never created. The total is right, only the periods are shifted.

## Bonus recipient

Turnover may be counted on some counterparties of a partner and the bonus credited to another one of the same partner,
with or without a trading point. `recipientCounterpartyId` of the agreement and of a program participation names it
(mutations `setRebateAgreementRecipient`, `setRebateParticipationRecipient`); it is shown on the cards and registries.

- A partner with one counterparty today needs no choice: it is stored at filing (agreement) or joining (participation).
- An agreement cannot be filed without a recipient (`RECIPIENT_REQUIRED`); it changes only in a draft, so it is fixed
  with the approved version.
- A participation recipient can be named or changed until a settlement exists for it (then `RECIPIENT_LOCKED`); an empty
  one can always be named.
- A named recipient that left the partner is never replaced automatically (owner, 2026-12-15): the settlement is not sent, shows the reason, and the replacement is a new approval (not built yet).
  Such a settlement is not submitted for approval (`RECIPIENT_LEFT_PARTNER`), not resent, and not handed to the ERP (the
  event is skipped as above); the card shows `sendBlockedReason` (`RECIPIENT_LEFT_PARTNER`, translated) until the recipient
  is a counterparty of the partner again.
  The recipient may leave between the approval in Work and the send, so the sender checks `recipientLeftPartner` itself right
  before it sends.
- The ERP event carries it as `recipientCounterpartyId`. Without a recipient that is a counterparty of the partner today
  the event is skipped with that reason and built again by the hourly republish once the cause is fixed.
- The recipient also needs a contract (own or main) with the organization of the settlement, the ERP's condition;
  without one the event is skipped with that reason.
- The approver reads it on the card: `rebate.agreement` and `rebate.settlement` send `recipient {id, name}` (Work 6.30.0),
  the id being the counterparty's ERP id.

## Internal agreements and programs

Internal is the default: `publishedToClient` of an agreement, a program and a participation is false until a manager
publishes it (only for an active, suspended or ended document). The client query for programs
(`rebateProgramsForMe`) requires both the program and the participation flag, and every new client surface of rebates needs its own
"unpublished stays hidden" test (`rebate-shop-surfaces.test.ts` lists the covered ones).

## Client view

Shop queries `rebateAgreementsForMe`, `rebateProgressForMe`, `rebateSettlementsForMe` answer the signed-in customer for the partner its counterparty belongs to today (link valid today), only for published agreements (`publishedToClient`, set by a manager through `publishRebateAgreement`, only for an active, suspended or ended agreement). The client gets the agreed terms (scale, limit, goal), the rate and step reached, the next threshold and rate, the data date, its settlements as `calculated` or `posted` (internal transfer states are not shown), and the partner progress: `factAmount` (turnover of the period so far), `goalPercent`, `missingToNext` (distance to the next threshold, null on the top step), `amountIfEndedNow` and `amountAtGoal`. A client never gets cost, margin, internal limits or another partner's terms or figures. Owner decision 2026-12-14, replacing the earlier hiding of the turnover, the goal percent and the distance: "nothing forbids it; on the contrary we allowed showing it" (the concept page of the client portal shows them). Without a fact the progress is null and the portal shows "not known yet", never zero.

- `amountIfEndedNow` = min(`amountFor(fact, rateFor(scale, fact))`, limit) minus the sum of the agreement's settlements, floor 0 (`amountIfEnded` in `rebate-scale.ts`).
- `amountAtGoal` = min(`amountFor(goal, rateFor(scale, goal))`, limit), the total bonus at the goal figure (settled amounts are not subtracted); null without a goal or when the goal is below the first step (`amountAtGoal`).

- **Registries and rights.** The registries of agreements and settlements (`/commercial-terms/rebates`) show the partners a holder of `ReadRebate` may see; they are narrowed by the reporting hierarchy for everyone but a whole-company partner scope (general director, superadmin): a manager and a head see and prepare the settlements, agreements, program participants and partner cards of the partners whose account owner is the caller or a subordinate at any depth, never by department or branch (`RebateVisibilityService`; others are refused, the registries list only the visible rows). Who approves next is configured in the approvals service; a step is skipped when the initiator is the approver. The responsible column and filter show the derived partner owner.

`rebateProgramsForMe` adds the mass programs the own partner has joined: only those where both the program and the participation are published, and only running ones (`active` or `suspended`, period not over, participation not exited), at most 20. Joining alone publishes nothing. It returns the number, status, period, the participant goal, the nearest deadline (end of the current settlement period) and the same turnover progress; no scale, limits, budget, scope or other participants. Before the start and without a fact the progress is null. The turnover is the partner's (all its counterparties), as in the agreements. The portal shows it on the account page and on the bonuses page.

## Mass programs (#486, ADR-010 stage 3, first slice)

One `rebate_program` serves many partners; there is no copy of an agreement per participant. Migration
`1791806400000-rebate-program`, sequence `mivend_number_seq_rebate_program` (type `rebate-program`), journaled entities.

- `rebate_program`: uuid, number, version, template (`rebate-program-turnover` v1, definition `kind: 'program'`, which also lists
  the allowed goal kinds, budget policies and joining modes as data), currency, period, settlement interval, metric, scale
  (rate on the whole turnover), `limitPerParticipant` and `limitProgram` (null = explicitly none), goal kind and figure,
  base period and zero-base flag (stored, not enforced yet), `budgetPolicy` (required, stored), status
  draft, active, suspended, ended. Only a draft is edited in place.
- Participant rules are an `applicability_scope` with `ownerType = 'rebate-program'`, owner uuid the program uuid, subject
  `partner`, saved through the existing `saveApplicabilityScope` (fixed or dynamic, exclusions). Activation needs the scope.
- `rebate_program_participation`: unique by program and partner; program version, fixed base and goal amount, commitment
  link (column only), joining mode `manager`, joined at, status joined or exited, exit date. An exit stores the date only.
- Admin API: `saveRebateProgramDraft`, `submitRebateProgram`, `suspendRebateProgram`, `resumeRebateProgram`, `endRebateProgram`,
  `joinRebateProgram`, `exitRebateProgram`; queries `rebateProgram`, `rebatePrograms(take)`, `rebateProgramParticipants`,
  `rebateProgramProgress` (fact from `RebateFactPort` over the period cut at the exit date; unknown stays null). Reads need
  `ReadRebate`, writes `ManageRebateProgram`. The program list has the registry switch only.
- Joining checks the partner against the saved scope through the scope port that `commercial-scope` fills (access enforced): not matched is
  `OUT_OF_SCOPE`, unknown `SCOPE_UNKNOWN` (fail closed). A repeat join returns the same row. Join, exit and status moves hold
  the lock `rebate-program:<uuid>`, so a join racing a suspend is serialized and parallel joins give one row.

### Accrual and settlement of participations

A participation is booked by the same accrual and settlement code as an agreement (`rebate-basis.ts` supplies the terms),
into the same `rebate_accrual_slice` and `rebate_settlement` tables: `agreementUuid` holds the participation uuid and
`programUuid` the program. Columns are added by the program migration `1791806400000-rebate-program`.

- Turnover is counted from the start of the program period, cut at the exit date, whenever the partner joined (as the
  progress shows it). The goal is progress only; the scale decides the money.
- `limitPerParticipant` caps the cumulative amount of one participant. `limitProgram` with `budgetPolicy = stop` is a
  contractual cap taken in booking order: a participant gets at most what the others left, where each of the others
  counts the larger of accrued and settled. `forecast-only` never caps. `cut-proportionally` with a program limit is not
  implemented: nothing is accrued or settled and a warning is logged.
- All accruals and settlements of one program run under the lock `rebate-program:<uuid>` (also join, exit, status), so
  the budget cannot be overdrawn by parallel writers. The turnover is read under the lock, one participant at a time.
- The ERP `ready` event of a program settlement carries the participation uuid as `agreementUuid` and the program number
  as `agreementNumber`.
- The settlement registry, the settlement card and the partner card history show program settlements with the program as
  the source; the partner is the one of the participation.
- Not built: the client view does not show program settlements, amounts, scale steps, exited or ended programs, or programs the partner could join.

Not built (later): proportional budget cut, base period and zero-base logic, goal kinds other than the single threshold, client
confirmation and automatic joining, the approval kind in Work (see below), rejoining
after an exit.

- **Program activation.** A draft never becomes active from the API. `submitRebateProgram` (draft to approval, under the lock
  `rebate-program:<uuid>`, needs a valid draft, participant rules and the actor's ERP id) queues a `rebate.program` request
  in the outbox of agreements (`external_rebate_agreement_approval_request`, unique program uuid + version). Approved makes
  the program active only when the participant rules still have the filed version; otherwise, and on rejected, returned,
  cancelled or a failed delivery, it returns to a draft as the next version. The last attempt is `RebateProgram.approval`.
- **Contract.** `rebate.program` is pinned from service contract 6.24.0 (`docs/external-approvals.md`); the approval service
  chooses the route.
- **Audience figure.** The body carries `participantScope.participantsCount`: partners the rules select at filing (capped at
  the preview limit). A stale slice makes it unknown and the filing is refused (`SCOPE_UNKNOWN`).
- **Words for the approver (6.27.0).** Both filings send the scope as names, never keys or ids as text: goods
  conditions, the counterparty scope with its count, the commitment target and the programme's participant conditions.
  A participant condition that cannot be named is not sent at all (the count still is).
- **Resume.** `resumeRebateProgram` moves only a suspended program to active, without a new approval. Turnover is still
  counted over the whole program period, the suspended time included.
- **Approved terms are fixed.** Program terms are editable only in a draft, and so is the program's `applicability_scope`:
  save, freeze and unfreeze refuse with `SCOPE_OWNER_LOCKED` otherwise (under the program lock, taken before the scope lock).
  A repeat save of the same rules is a no-op. Other conditions need a new program; participations stay. A dynamic scope
  still follows the data: the rules are approved, not a member list.
- **Participant base and goal.** `baseAmount` and `goalAmount` of a participation are typed by a manager; before accrual exists they must come from the analytics fact of the base period or be approved.
- **Join and exit dates.** Joining needs a program whose period is not over; the scope check runs under the program lock; an exit date must lie between the join date and the program end.
- **Re-joining after an exit** is refused (`ALREADY_EXITED`); whether a partner may return is a business decision still open.

## Assortment metric ("bought N of M")

- Terms: 1 to 30 items (product, brand or category by ERP id) and a target N; one rate, no money goal. The scale is a single step with threshold 0, so accrual and reversal reuse the turnover path.
- An item counts when its net shipped quantity over one settlement interval is above zero, inside the document's scope and the partner's counterparty links. Target met: rate x turnover of that interval; not met: nothing. Analytics error or over the call limits: unknown, nothing is booked.
- Each interval is judged alone and a settled interval is not judged again: a later return lowers the interval it is dated in.
- Settlements and accrual slices keep `assortment {met, total, target}` (`met` = items bought).
- Approval requests (contract 6.31.0) send `assortmentItems` (`id` = ERP id) and `assortmentTarget`; a settlement request sends `assortment` counts.

## Interim guard against paying twice (#503)

- Filing or activating an agreement, and joining a program, is refused while another live rebate of the partner (in approval, active or suspended, any metric, agreement or joined program) overlaps in period, goods and counterparties; an unknown scope counts as overlapping. The guard stays until #503 applies the compatibility policy.

## Partner card

The rebate block of the partner card is one read, `rebatePartnerCard(partnerUuid)` (`ReadRebate`): counters, open
agreements with the latest accrual fact and the sum of settlements the ERP did not refuse, program participations with
their fact (one analytics call per distinct period and currency), open programs the partner is not in, and the last 20
settlements; each list holds at most 20 rows. `rebateProgramPartnerCheck` answers whether a partner fits a program
scope before joining. The "forecast" is the rate reached now times the turnover to date, capped by the limit; the
"confirmed" amount is the settlements. Special terms and marketing activities of the card are separate blocks.

## Document map

How the documents of the commercial terms section lead to one another; the manager portal pages show this chain in a
"Related documents" block (`RelatedDocuments.vue`).

```text
partner
  -> bonus agreement (own page; draft until approved)
       -> goal: a contract commitment of one of the partner's counterparties (link) OR a typed figure, never both
       -> accrual slices (no page: the agreement page shows progress, rate, step)
            -> settlement (own page per agreement and period)
                 -> ERP document (transfer status, ERP id, note on the settlement page)
mass program -> participation of a partner (no page yet; joined from the program, not copied per partner)
applicability scope -> belongs to a program or a special term (no page yet; edited by the scope builder)
```

- The agreement stores the commitment by `uuid`; the commitment itself lives in the counterparty's contract, so its link opens the contract.
- A settlement belongs to exactly one agreement and period; its page links back to the agreement and the partner.
- Entries without a page are text in the block until their pages exist.

## Mechanism templates (ADR-010)

Entity `MechanismTemplate`, table `rebate_template` (kept, so documents keep their references). Portal: Settings, Commercial terms, Templates.

- One row per version, each with its own uuid; versions of a template share `key` and the human `number`.
- Status `draft`, `published`, `retired`. Only a draft row is edited. At most one draft and one published version per key (partial unique indexes plus an advisory lock). Publishing retires the version published before it.
- Retire withdraws the whole template from new documents. Documents keep the version they were made from.
- A rebate draft on a superseded version has to pick the current one before it can be saved or submitted; `rebateTemplates` lists superseded versions with `current: false`, so existing documents keep their name.
- Rights: writes and drafts need `ManageCommercialSettings`; `ReadRebate` reads published and retired versions.
- Admin API: `mechanismTemplates`, `mechanismTemplate`, `mechanismTemplateOptions`, `create…`, `updateMechanismTemplateDraft`, `publishMechanismTemplate`, `createMechanismTemplateVersion`, `retireMechanismTemplate`.
- The built-in catalog (`templates/mechanism-template-catalog.ts`) is seeded once per key. Rebate templates whose metric no accrual calculates cannot be published.
- Read by rebate agreements and programs: metrics, intervals, goal kinds, budget policies, joining modes, the maximum rate, allowed roles and field rules. Not read yet: control level, compatibility; special terms and marketing activities read the published version of their own kind (`docs/special-terms-and-marketing.md` "Templates").

### Template terms in agreements and programs

- Allowed roles: saving or filing a document from a template needs one of its roles (`ROLE_NOT_ALLOWED`); no role listed means everyone with `ManageRebateAgreement`; a superadmin passes. `RebateTemplate.usable` tells the form.
- Field rules (`templates/document-terms.ts`, issues `TERM_<FIELD>_<REQUIRED|FIXED|BELOW_MIN|ABOVE_MAX>`), checked on save and again on filing: interval, rate of every step, goal figure, commitment (agreement), limits. A locked or hidden field takes the default when left empty and refuses another value; money defaults and ranges are minor units; "no limit" is refused when the limit is required or has a maximum.
- Not enforced: `basis` (no such field on the documents), `period` and `scope` beyond what every document already needs. A linked commitment satisfies a required goal. When the goal has a range, the commitment must be an amount commitment in the currency of the agreement with its target inside it (`TERM_COMMITMENT_<BELOW_MIN|ABOVE_MAX|UNCOMPARABLE>`, checked on save and on filing).
- Scope: a program's participants (`purpose` main) and an agreement's goods and counterparties (`ownerType` rebate-agreement, purposes `goods` and `counterparties`, optional) are edited in the forms by the scope builder (needs `ManageCommercialScope`). Both are fixed once the document leaves the draft (`SCOPE_OWNER_LOCKED`). The agreement card shows them read only.

### Turnover under a scope

Every reader of the turnover names the document it reads for, and the saved scopes become a filter (`rebate-turnover-filter.ts`, built by commercial-scope, applied by analytics):

- Agreement counterparties: only the partner's counterparties that match count. Goods: only the matching sales lines count.
- Program: a participant counts only while it matches the program scope. A participant definitely outside it is not participating: nothing new is accrued (`skipped`), nothing already booked is reversed, and what was accrued is still settled: a period due while it is outside pays the accrual slices dated up to the period end, less what was paid, and the program page and the partner card say so (`rebateProgramOutsideScope`, `RebatePartnerProgram.outsideScope`). When membership cannot be computed the turnover is unknown.
- Goods conditions the sales service can filter by: products, brands and categories, included or excluded, and a fixed (frozen) list of at most 10000 products. A name condition, `not in` as an inclusion, two conditions of one kind that must both hold, more than 20 alternatives or a value without an ERP id make the turnover **unknown**, never the whole turnover.
- Approval request: the Work contract of `rebate.agreement` takes the counterparty count (`scopeSize`) and the included brands and categories (`facts.brandIds`, `facts.categoryIds`). It has no field for the scope conditions, exclusions, products or the commitment target.
