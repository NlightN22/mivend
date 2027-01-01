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
| Progressive scale, individual turnover agreements (section "Progressive scale") | implemented |
| Accrual slices, twice a week, reversal for a return, unknown fact is never zero | implemented |
| Settlement per period, number from a sequence, one per agreement and period | implemented |
| Turnover from analytics by the dated partner-counterparty link | implemented (`RebateTurnoverAdapter`) |
| Approval kind `rebate.agreement` in Work | sent and the result consumed (contract 6.19.0, pinned 6.48.0); Work has no other rebate approval kind than `rebate.agreement`, `rebate.program`, `rebate.participation`, `rebate.settlement`, `rebate.overlap`, all live (confirmed by Work 2026-12-22) |
| `ready` event to the Integration Service (`mivend.rebate-settlement.commands.v1`) | implemented: queued through the outbox when a settlement is approved (see "Settlement approval"), one event per settlement (skipped with a reason when the organization or the counterparties are ambiguous), re-published while not sent; contract `event-contracts` 0.122.0 published; topic and ACL wait for the owner |
| Facts back (`erp.rebate-settlement.events.v1`: accepted, rejected, posted) | implemented: inbox stream `rebate-settlement` (see "Facts back"); contract 0.123.0; topic and ACL wait for the owner |
| Real rebate reserve in the floor (`RebateReserveProvider`) | decided 2026-12-15: highest step of every live agreement or program covering the goods; fail closed when the scale cannot be read; built (`LiveRebateReserveProvider`, `RebateReserveRateService`) |
| Settlement approval in the approvals service, with adjustment and recalculation and the mine / department / all switch of the registries | implemented |
| Progress, client view, partner card block, registers with the shared list engine | implemented (sections "Client portal of mass programmes", "Growth", partner card blocks) |
| Mass rebate program (#486): data model, admin API, manager joining, progress, accrual and settlement of participations | implemented (section "Mass programs"); submit for approval sends `rebate.program` to the approvals service |
| Volume metric (kilograms) | implemented (section "Volume metric") |
| Commitment fulfilment metric | implemented for individual agreements (section "Commitment fulfilment metric"); template stays draft, Work does not take the metric yet |
| Base period and zero base, automatic joining of mass programs (#486) | implemented (section "Base period and zero base", daily task `rebate-program-auto-join`) |
| Payment condition, progressive scale of mass programs | later |

## Model

- `rebate_template` holds the mechanism templates (see "Mechanism templates" below); rebate documents read `definition` of a published row.
- `rebate_agreement`: the partner owns it. Terms: currency, period, settlement interval, metric, scale, optional limit
  (null = explicitly none), goal (a link to a partner commitment of the same partner or a typed figure, never both; see "Goal"). Only a draft is edited in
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

## Progressive scale

Owner decision 2026-12-20: each step's rate applies to its own part of the turnover, and the total is spread over the
sales lines in proportion to their amounts (the same line allocation as for the whole turnover).

- **A separate template**, `rebate-turnover-progressive` (seeded published; the seed adds it to existing environments at
  start). The method is `definition.scaleMethod` of the template, not editable and carried over its new versions; such a
  template publishes only for `rebate-agreement` on `turnover`. An agreement copies it into `scaleMethod` on save.
- **Money** (`scaleAmount` in `rebate-scale.ts`): the sum of the parts, rounded down once on the total; the limit caps it.
  Accrual, settlement, recalculation, recovery after returns, the client's "if ended now", forecast and
  amount at the goal, and the concession estimate of the approval request all use it.
- **`ratePercent`** kept with slices, settlements and messages is the rate of the highest step reached, so
  `turnover x rate` is more than the amount. The Work contract has no scale-method field: the approver learns it from the
  template name. The reserve rate stays the highest step (an upper bound).

## Volume metric (6.45.0)

Templates `rebate-volume` (agreement) and `rebate-program-volume` (programme). Scale thresholds are whole kilograms of
goods shipped net of returns; the payout is a percent of the money of the same goods (owner decisions 2026-12-20,
ADR-010). Code: `rebate-volume.ts`.

- The kilograms and the money come from the same analytics sales lines (`ListSalesLines`, contract v0.33.0,
  `weight_kg` at sale). Goods without a weight (`weight_unknown`) are left out of both; their money is stored as
  `unweighedAmount` and shown on progress, the settlement page and the client view. Unknown lines keep the fact unknown.
- The data date of the fact is the analytics `data_as_of`.
- No money goal stands beside a kilogram scale, on the document or per participant (`VOLUME_GOAL_NOT_ALLOWED`).
- The step reached by kilograms gives one rate for that money (`volumeScale`). Slices and settlements keep `volumeKg`;
  the settlement request sends it as `achievedVolumeKg` (omitted when returns made it negative). Limit and concession
  estimate stay money. The price floor reserves the highest step, as for turnover.
- A recovery takes the returned kilograms off the settled weight and re-reads the step.
- There is no forecast and no "amount at goal".
- Migration `1791820000000-rebate-volume` also publishes the built-in draft template.

## Commitment fulfilment metric (#482)

Template `rebate-fulfilment` (agreements only). The scale is one step: threshold 100 (percent of the commitment) and one
rate; nothing is paid below 100%, nothing more above it. Code: `rebate-fulfilment.ts`, `rebate-fulfilment-snapshot.ts`.

- The linked partner commitment is required: in effect, money in the agreement currency or kilograms, same period as the
  agreement. Its terms (kind, target, goods) are copied into `commitmentTerms` on save and again on filing; a later change
  of the commitment needs a new version. No typed money goal, no own goods or counterparty conditions
  (`COMMITMENT_SCOPE_CONFLICT`).
- The fact is the paid sales lines of the partner over the commitment's goods (whole, brand or category) and the whole
  period; a kilogram commitment counts weighed goods only (the rest is shown as not counted). The payout is the rate on
  the money of those lines. Unpaid sales are not counted (owner decision 2026-12-22: the rebate follows payment, never shipment, although the commitment card itself counts shipped goods); a period that is not fulfilled yet creates no settlement and is
  checked again by the next run. Holders merged into the partner earlier are counted only by their counterparty links.
- Interval `end` only. Progress is read live; below 100% no slice is booked. A return that drops the fact below 100%
  reclaims the whole rebate. The price floor reserves the rate; without own scope conditions it reserves on all goods.
- The approval request sends `metric: commitment-fulfilment`, the commitment id and its target (kg with `unit`). The Work
  contract takes this metric since 6.48.0.
- Migration `1791838000000-rebate-commitment-terms`.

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

The runtime rules, limits and the deployment dependency are in `docs/rebate-settlement-lines.md`. A recovery is created confirmed and goes to the ERP automatically: it has no review step and no approval request, only regular settlements are approved. Owner decision 2026-12-22: a recovery after a return of goods shipped under a bonus programme runs automatically, with no threshold. Source of the earlier decision: the owner, by voice on 2026-12-16 (relayed by the release and the planning sessions): there is no sense approving it, the decision was already taken in the documents. If the confirmed event is lost, the send to the ERP can be delayed until the next accrual run after one hour, which republishes every confirmed settlement still not sent; the reconciliation block shows such a recovery as not sent.

## Registry switch

`ownership` = `mine` | `team` | `all` on the registry queries, ANDed to the user's filter through the shared engine, so
it only narrows. The responsible is the derived partner owner (agreements, settlements), the initiator (special terms,
marketing activities) or the drafter (mass programs); `team` is the caller with every subordinate of the reporting
hierarchy. Records without a responsible show only under `all`.

## Why a settlement was not sent

The settlement card shows the latest recorded skip of the `ready` event (`outboxSkipReason`, resolved in `erp-integration` on `RebateSettlementCard`, same right as the card) while the settlement is confirmed and not sent. The latest outbox row decides, so a rebuilt event after the cause is fixed clears it. The manager portal translates the known reasons (`outboxSkipReason.ts`); unknown text is shown as is.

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
incoming facts, so a double click queues one event. Changing the recipient or other data is allowed only
before the first send, through a new approval; a sent settlement is never edited, a correction is a new settlement (owner decision 2026-12-22).

**ERP reconciliation.** The registry page shows what was handed to the ERP per state and the differences to look at, read only and never a condition of any flow; see `docs/rebate-erp-reconciliation.md`.

## Rights

Each role of ADR-010 has its own right (actions, not roles; roles are data edited in the admin UI):

| Right | Opens | Default roles |
| --- | --- | --- |
| `ReadRebate` | rebate reads and registries; whatever names a partner also needs `ReadPartners` | general director, marketer, department head, manager |
| `ManageRebateAgreement` | individual agreements | operator, manager, marketer, general director |
| `ManageRebateProgram` | mass programs, joining and leaving | general director, marketer |
| `RecordRebateAcceptance` | record, on behalf of a partner, its acceptance of the terms of a program; needs `ReadPartners` and the partner in the caller's hierarchy | general director, manager (release 1.1.192) |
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
on the outbox row; a result for another version is ignored. Owner decision 2026-12-15, built: the manager of a partner and any superior head in the reporting hierarchy prepare and send settlements for approval
(`ReviewRebateSettlement` of the manager and department-head roles; `RebateVisibilityService` admits a partner only when its account owner is the caller or a subordinate,
whole-company scope sees all, a linked user and a partner without an owner are refused). The request carries the initiator; when the approver is the initiator the approvals service skips the step.

## Goal (#498, ADR-010 owner decisions 2026-12-14, item 1)

- A goal is **either** a link to a partner commitment **or** a typed figure, never both and, when the template requires a goal,
  never neither. Both set is refused on save and on filing with `GOAL_AMBIGUOUS`; a missing one is `TERM_GOAL_REQUIRED` /
  `TERM_COMMITMENT_REQUIRED` from the template field rules. The contract commitment is no longer a goal source.
- The linked commitment (`goalPartnerCommitmentUuid`, agreement and program participation) must belong to the same partner, be in
  effect, be an amount in the currency of the document and have exactly the period of the document: `GOAL_COMMITMENT_NOT_FOUND`
  (also another partner's), `_NOT_EFFECTIVE`, `_UNCOMPARABLE` (volume, another currency or a target below one minor unit), `_PERIOD`.
  The product scope of the commitment is not compared with the goods scope of the document.
- **Snapshot.** The target (minor units) is copied into `goalSnapshotAmount` of the agreement when it is saved and again when it
  is filed, under the agreement lock and with the commitment row read `FOR SHARE`; an approved version never moves with the
  commitment, a new approval (the draft of the next version) takes the change. A participation copies it into its `goalAmount`
  when it joins. Progress, accrual, registers and client reads use the effective goal `COALESCE(goalAmount, goalSnapshotAmount)`.
- Joining a program: `goalAmount` and `goalPartnerCommitmentUuid` are exclusive; with neither the program's own goal figure is the default.
- Migration `1791810500000-rebate-partner-commitment-goal` turns an existing contract commitment link into a typed figure (amount
  commitment in the currency of the document, target times 100, only where no figure was typed); an unknown target leaves the goal empty.
  The conversion is lossy: a link to a volume commitment, a commitment in another currency or one with a zero target becomes an empty goal (prod held no rows in `rebate_agreement` or `rebate_program_participation` when checked). It is rerunnable; its `down` keeps the copied figure as the typed one.
- Manager portal: the goal block of the agreement form offers "no goal", "partner commitment" (picker of the partner's commitments in
  effect in money; choosing one fills the period) and "turnover amount"; the card shows the commitment number and the copied target.
  The program join action has no goal picker yet (API only).

## Registries (#488)

The manager portal section "Commercial terms" (`/commercial-terms`, pages listed in `api/commercialTerms.ts`) holds the
registries over all partners: `rebateAgreements(options)` and `rebateSettlementsRegister(options)`, both on the shared list
filter engine (`rebate-register-query.ts`; the order comes from `listSortSql`) behind `ReadRebate`.

Agreement columns: rate and step come from the latest slice (a reversal too) of the current version; "expected rebate" is
the sum of that version's slices (accrued to date, before settlements); the goal is the typed figure or the target copied from
the partner commitment ("Goal"); fulfilment is turnover against that goal; the responsible is the derived partner owner (`partnerOwnerSql`).
A figure without a source is unknown, never zero. Known limit: a run that adds no money (limit reached) writes no
slice, so turnover and fulfilment against a typed figure can lag.

Settlement columns: source (the agreement or the mass program, with a link to its page), turnover base (start of the
agreement or program period to period end), rebate amount and ERP transfer status. The review status is a column and a filter; the amount shown is the calculation plus its adjustments.
`take` is clamped, `totalItems` stops at the capped-count ceiling (`totalItemsCapped`). An agreement row opens the agreement page
(`/commercial-terms/rebate-agreements/:uuid`; a new one is `/new`, with `partner` and `partnerId` when the partner card
starts it), a settlement row the settlement page (`/commercial-terms/rebate-settlements/:uuid`, read by `rebateSettlement`).

Territory and brand filters of the agreements register (A5, #487): rows are visible per partner (the owner chain), and the
filters run after that scope in the same `WHERE`, so totals and items only ever narrow what the caller may see (`in` and
`notIn` alike; an unknown territory and one holding only hidden partners answer the same). The territory is the partner's own
current primary `partner_territory_member`, the fact that derives its owner and that the partner card shows to everyone who
sees the partner (`partnerPrimaryTerritoryIdsSql`); it is never taken from counterparties, whose visibility differs (the
reverted first attempt did). The brand is read from the goods scope (`purpose = 'goods'`): an included `product.brand`
criterion names it; an agreement with no goods scope, or none with a product criterion, is the whole assortment and matches
every brand (`wildcardSql` of the list engine). Assumption: a scope limited only by categories or products, or by exclusions,
matches no brand; brands of the assortment metric are not read.
Known limit: the territory picker lists territories inside the caller's own territory scope, so a manager with a narrow scope may not find their own territory there although the column shows it.

## Source of truth of the amount

mivend computes the amount (owner, 2026-12-13). The ERP does not recalculate an agreement of this kind; how the posting
is shaped in the ERP (a separate document, a debt correction with a kind, lines) is for the Integration Service and the
ERP side to design on top of the event. `amount` of a settlement = the agreement's accrual up to `periodTo` minus what
earlier settlements paid, always above zero; a return after a settlement lowers the next one and never edits a sent one. This is a known gap when no next settlement follows; a settlement now carries its lines and a return of settled goods after a payout is withheld by a recovery, for the assortment and growth metrics too ("Settlement lines and recovery").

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
- A filed agreement changes its recipient only through `requestRebateRecipientChange`: the whole agreement with the new
  recipient goes to approval under its own document id (`rebate_recipient_change`), one at a time; the agreement keeps the
  old recipient until it is approved. A settlement not yet filed for approval then goes to the new one; one already on approval keeps the recipient of its request.
- A named recipient that left the partner is never replaced automatically (owner, 2026-12-15): the settlement is not sent, shows the reason, and the replacement is a new approval.
  Such a settlement is not submitted for approval (`RECIPIENT_LEFT_PARTNER`), not resent, and not handed to the ERP (the
  event is skipped as above); the card shows `sendBlockedReason` (`RECIPIENT_LEFT_PARTNER`, translated) until the recipient
  is a counterparty of the partner again.
  The recipient may leave between the approval in Work and the send, so the sender checks `recipientLeftPartner` itself right
  before it sends.
- The ERP event carries it as `recipientCounterpartyId`. Without a recipient that is a counterparty of the partner today
  the event is skipped with that reason and built again by the hourly republish once the cause is fixed.
- The organization of the settlement is that of the agreement's covered contracts (a program: of all contracts of the\n  partner's counterparties); more than one organization is published as one ERP document per organization (#501, below).\n- The recipient also needs a contract (own or main) with the organization of the settlement, the ERP's condition;
  without one the event is skipped with that reason.
- The approver reads it on the card: `rebate.agreement` and `rebate.settlement` send `recipient {id, name}` (Work 6.30.0),
  the id being the counterparty's ERP id.

## Signed documents of an agreement (#484, owner 2026-12-14)

The base document is the supply contract of the counterparty. The signed supplementary agreement is attached to the
**contract** (file kind `supplementary-agreement`, the existing contract file store and rights `ManageContractFiles`); the
agreement stays on the partner and lists its **covered contracts** (`rebate_agreement_contract`: uuid, agreement uuid,
contract id, unique per pair). One signed document per covered contract. Annex 1 and the monthly report are built (see "Annex 1 and the monthly accrual report"); the offset act is not.

- **Covered contracts.** A term of the agreement: `setRebateAgreementCoveredContracts` replaces the list while the agreement is a
  draft (`NOT_EDITABLE` otherwise). Each contract must be a customer contract of a counterparty linked to the partner today
  (`CONTRACT_NOT_OF_PARTNER:<ids>` refuses the whole call); at most 200. Without a saved list the agreement covers every
  active customer contract of the partner's linked counterparties: shown as a preview (`isDefault`), saved when the agreement
  is filed, so the filed version names its contracts. A partner with none cannot file (`COVERED_CONTRACTS_REQUIRED`).
- **Attaching.** `uploadContractFile(kind: "supplementary-agreement", subjectType: "rebate-agreement", subjectUuid)` is accepted
  only for a covered contract of that agreement (`CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE`); the owner of the partner and a superior in the reporting hierarchy may attach it although the counterparty is not in their book (`docs/access-control.md` "Contract files"); a kind that some rule requires needs
  the object, any other kind takes none (`CONTRACT_FILE_SUBJECT_KIND_MISMATCH`). A new file for the same contract, kind and
  agreement replaces the previous one; files of other agreements stay.
- **The rule is data.** `required_signed_document` (object type, file kind) says which kind an object type needs on each
  contract it covers; the rebate plugin seeds its row at start. The evaluator is pure (`evaluateRequiredDocuments`: rules, covered
  contracts, attachments of that object give required, attached and missing per contract) and is the one mechanism for every
  object type (the equipment contract of #492 adds a row and a stage, not a second implementation).
- **The gate is a check.** `manager.signed-document-required`, stage `activate-rebate-agreement`, default `block`; a policy row
  can soften it to `warn` or `info`. Filing (`submitRebateAgreement`) refuses with `SIGNED_DOCUMENT_REQUIRED:<contract ids>`
  under the agreement lock. The agreement activates when the approval arrives; the same gate runs again there, and an agreement
  whose document went missing meanwhile goes back to a draft as the next version, like an overlap found at that moment.
  `rebateAgreementSignedDocuments(uuid)` gives the UI required, attached and missing per contract and whether the policy blocks.
- Not guarded: removing a signed file after activation, and resuming a suspended agreement.

## An agreement and its contracts (owner 2026-12-20)

1. Terms (scale, period, payout limit) stay one per partner; turnover is consolidated. **Implemented.**
2. Paper is per legal entity: a supplementary agreement to its own contract, same terms, the recipient named.
3. A contract that ends is finished and its supplementary agreement ends with it. Purchases up to the end date stay in the
   turnover; later purchases of that counterparty do not count unless it has another covered live contract.
   **Implemented (#484).** A terminated contract without a term is dated by the day the daily
   contract closer first saw it terminated (stored once on the covered contract row); one already terminated before that
   takes the day of the first run.
4. No live covered contract left: the agreement ends, with settlement of the elapsed period. **Implemented (#484):** the
   contract closer ends it and cuts its period at the last contract end.
5. The recipient has no live contract: the payout is held until another recipient is named. **Implemented (#484):** approval
   and resend refuse with `RECIPIENT_NO_CONTRACT` until another recipient is approved.
6. An agreement whose own period is over is ended by the contract closer. **Implemented (#497).**

A running agreement holds no contract open; one still in checking or on approval holds its last live covered contract.

**Decided (owner, 2027-01-01):** a counterparty (legal entity) may receive the bonus for another counterparty's purchases
only inside one partner; the partner is the only boundary. Never across partners. No legal review gate: the guards are
`assertRecipientInPartner` / `recipientLeftPartner` above, and the counted counterparties are those of the same partner.

## A new version of a running agreement (#484)

Approved terms never change in place. `newRebateAgreementVersion` makes a successor draft of an active or suspended
agreement with the same terms, covered contracts, conditions and recipient, linked by `supersedesUuid`; it is edited,
signed and approved like any agreement. Its start is at least 10 working days ahead (Monday to Friday, no holiday
calendar), checked when it is made and filed; an approval that comes too late for the notice returns it to draft, so the
signed start never moves by itself. The successor keeps the partner and currency of the replaced agreement and starts
after it began (checked on save, filing and activation). On activation the replaced
agreement gets the day before as its last one.

Owner decision 2026-12-21: each version counts its own turnover, with no carry-over; the new scale does not revalue
purchases made before its start.

## Document templates (#484, owner 2026-12-17)

The body of a printed document is **data, not code**: an administrator uploads it as an HTML file through the product, and it is
stored only in the private files bucket (`${S3_BUCKET}-files`, key `document-templates/<uuid>.html`), never in the repository,
never in the asset bucket. The repository carries the mechanism, the placeholder check and a neutral sample used by tests
(`documents/src/__tests__/fixtures/supplement-sample.html`). The text of a real template never enters the repository, a test or a doc.

- **Kinds are a code list** (`TEMPLATE_KINDS`) because a kind carries behaviour: today `rebate-agreement-supplement`. One active
  template per kind (`document_template`, unique on kind). Uploading a body for a kind replaces the file and **resets the
  approval** (`approved=false`, approver cleared); the previous file is removed after the commit. Upload and approval run under one
  lock per kind, and `approveDocumentTemplate(kind, bodySha256)` requires the hash of the body that was read (`TEMPLATE_HASH_REQUIRED` when empty) and refuses with `TEMPLATE_CHANGED` when the body is not that one.
- **Rights.** `ReadDocumentTemplate` (list, body), `ManageDocumentTemplates` (upload), `ApproveDocumentTemplate` (approve); upload and
  approve are different rights on purpose. All three: general director and superadmin (release 1.1.189). An unapproved template
  cannot print.
- **Placeholders** use `{{name}}`. Validation on upload (`validateTemplateBody`): known names only (`TEMPLATE_UNKNOWN_PLACEHOLDER`
  with the names), HTML text up to 512 KiB, no script, frame, object, embed, link, base or form markup, no inline event handler,
  no `javascript:`, no `<meta http-equiv=refresh>`, no `@import` or non-`data:` `url(` (`TEMPLATE_FORBIDDEN_MARKUP`), no unbalanced braces. This filter is defense in depth, not the protection: the PDF of an uploaded body is rendered with JavaScript off and every request except `data:` and `about:blank` aborted (`PdfBrowserService.renderUntrustedPdf`), so a template cannot reach a network address or a local file. Rendering (`renderTemplate`) escapes every value; a used
  placeholder without a value is `TEMPLATE_VALUE_MISSING` with its name, never an empty string.
- **`rebate-agreement-supplement` placeholders:** `partnerName`, `partnerTaxId` (bonus recipient counterparty, else the first
  counterparty linked today), `organizationLegalName`, `organizationTaxId`, `organizationAddress`, `organizationBankName`,
  `organizationBankAccount`, `organizationBankBik`, `organizationCorrespondentAccount` (first active organization),
  `agreementNumber`, `agreementDate` (day the agreement was drafted), `periodFrom`, `periodTo`, `settlementInterval`, `currency`,
  and `rateScaleRows`: one `<tr>` per scale step with two `<td>` (threshold, percent), to be placed inside a table body. A turnover
  threshold is shown in major units with two decimals, a growth or assortment threshold as the plain figure; the percent is the
  rate without a sign.
- **Print.** `printRebateAgreementSupplement(uuid)` (`ManageRebateAgreement` and `ReadPartners`, the agreement's partner scope)
  renders the approved body through the existing PDF browser path, stores the PDF in the files bucket
  (`rebate-agreement-documents/<uuid>.pdf`) and records `rebate_agreement_document` (one row per print: agreement uuid, kind, file
  key, time, issuer name, `organizationName`: the legal name of the organization requisites substituted, shown in the print result). The stored PDF is what is shown later and is never rendered again with a newer text.
  `rebateAgreementDocuments(uuid)` (`ReadRebate`) lists them newest first with `downloadUrl` (`/rebate-agreement-document/<uuid>`,
  same visibility, otherwise 404). The renderer is registered into the rebate plugin by the documents plugin (`RebateDocumentRenderPort`).

## Annex 1 and the monthly accrual report (#484)

Two more template kinds on the same mechanism as the supplement (body is data, uploaded and approved by people, or the neutral default body of the kind until one exists, stored in the
files bucket; every print is a new numbered row of `rebate_agreement_document` with the PDF kept). Every print, supplement
included, takes a digits-only number from `mivend_number_seq_rebate_document` (`documentNumber` placeholder); `number` is null
only for prints issued before (migration `1791835000000`).

- **`rebate-agreement-annex`** (`printRebateAgreementAnnex(uuid)`, `ManageRebateAgreement`, any status): the accrual parameters read
  from the agreement, never typed: period, currency, scale rows, payout limit, how the scale applies, the accrual rule (base is
  shipped sales net of returns, settlement interval, metric wording incl. kilograms, growth base, assortment list) and the goods and
  counterparties the accrual counts. Goods and counterparties come from the same turnover filter the accrual uses
  (`RebateFactPort.scopeFilter`), named by ERP id; a filter that cannot be computed, a name that cannot be found or an empty
  counterparty set refuses with `REBATE_ANNEX_SCOPE_UNKNOWN`, so the form never says more or less than the accounting. Values come in
  `...Ru` / `...En` pairs; the template author writes both languages.
- **`rebate-accrual-report`** (`printRebateAccrualReport(uuid, month)`): for an ended calendar month inside the agreement period of an
  agreement that is active, suspended or ended. It lists the booked accrual slices whose last day falls in the month (period, sales
  counted in the settlement interval so far, kilograms for volume, rate, amount booked; reversals are negative rows), the sum for the
  month and the sum from the start to the month end, and the data date. Nothing is computed here beyond summing booked rows. A month
  without booked rows is refused (`REBATE_REPORT_NO_ACCRUAL`), never printed as zero; `REBATE_REPORT_MONTH_INVALID`,
  `REBATE_REPORT_NOT_ACTIVE`. Growth agreements book no slices, so they have no report until the settlement.
- Manager portal: the agreement page "Printed documents" block prints the supplement, Annex 1 and the report (month input), and
  lists all prints with number and month. Placeholders of the new kinds are on the document templates page.
- **Sending the report (decided 2026-12-22, producer decision, owner may correct).** A daily task (07:30, after the accrual pass,
  central only) tells the live portal logins of the partner of every published, active, suspended or ended agreement what
  the agreement accrued in the last ended calendar month: one in-app notification of the type `rebate-accrual-report`
  (the existing notification subsystem; source id `<agreement number>:<YYYY-MM>`; the portal words it in ru/en from the
  stored `<agreement>|<month>|<accrued in the month>|<accrued to date>|<currency>`; it says the accrual is not a payout).
  The type is registered off (`enabledFrom` empty): nothing is sent or remembered until the owner sets a date, and then the
  last ended month is sent once. `rebate_accrual_report_notice` keeps one row per agreement and month (unique), written
  under a per-agreement-and-month lock, so a repeat or parallel run sends nothing twice. A month without booked accrual is
  never reported (no zero report) and a growth agreement has none until its settlement. The 3 working days are met by sending
  on the first daily pass after the month's last slice is booked; slices come from the twice-weekly accrual pass, so the
  last slice of a month can land up to 3 days late. Not built: e-mail (the notification subsystem has no e-mail channel and
  no per-type channel settings), the PDF for the client (the printed report stays a staff document), the offset act.

## Internal agreements and programs

Internal is the default: `publishedToClient` of an agreement, a program and a participation is false until a manager
publishes it (only for an active, suspended or ended document). The client query for programs
(`rebateProgramsForMe`) requires both the program and the participation flag, and every new client surface of rebates needs its own
"unpublished stays hidden" test (`rebate-shop-surfaces.test.ts` lists the covered ones).

## Client view

Shop queries `rebateAgreementsForMe`, `rebateProgressForMe`, `rebateSettlementsForMe` answer the signed-in customer for the partner its counterparty belongs to today (link valid today), only for published agreements (`publishedToClient`, set by a manager through `publishRebateAgreement`, only for an active, suspended or ended agreement). The client gets the agreed terms (scale, the optional bonus cap `limitAmount`, goal), the rate and step reached, the next threshold and rate, the data date, its settlements as `calculated` or `posted` (internal transfer states are not shown), and the partner progress: `factAmount` (turnover of the period so far), `goalPercent`, `missingToNext` (distance to the next threshold, null on the top step), `amountIfEndedNow` and `amountAtGoal`. A client never gets cost, margin, the program budget or another partner's terms or figures; the cap is shown only when set, never as zero. Owner decision 2026-12-14, replacing the earlier hiding of the turnover, the goal percent and the distance: "nothing forbids it; on the contrary we allowed showing it" (the concept page of the client portal shows them). Without a fact the progress is null and the portal shows "not known yet", never zero.

- `amountIfEndedNow` = min(`amountFor(fact, rateFor(scale, fact))`, limit) minus the sum of the agreement's settlements, floor 0 (`amountIfEnded` in `rebate-scale.ts`).
- `forecastBonusAmount` and `forecastTurnover` (agreements without an assortment) = the same evaluator over the turnover so far at linear pace across the whole period (`forecastOf` in `rebate-forecast.ts`); null before the period, without turnover or scale, and until min(14 days, 10% of the period) has elapsed; the client label is "conditional forecast" (never "expected bonus") and null shows "forecast appears later"; the rate never exceeds the top step and the amount never the limit.
- `amountAtGoal` = min(`amountFor(goal, rateFor(scale, goal))`, limit), the total bonus at the goal figure (settled amounts are not subtracted); null without a goal or when the goal is below the first step (`amountAtGoal`).

- **Registries and rights.** The registries of agreements and settlements (`/commercial-terms/rebates`) show the partners a holder of `ReadRebate` may see; they are narrowed by the reporting hierarchy for everyone but a whole-company partner scope (general director, superadmin): a manager and a head see and prepare the settlements, agreements, program participants and partner cards of the partners whose account owner is the caller or a subordinate at any depth, never by department or branch (`RebateVisibilityService`; others are refused, the registries list only the visible rows). Who approves next is configured in the approvals service; a step is skipped when the initiator is the approver. The responsible column and filter show the derived partner owner.

`rebateProgramsForMe` adds the mass programs the own partner has joined: only those where both the program and the participation are published, and only running ones (`active` or `suspended`, period not over, participation not exited), at most 20. Joining alone publishes nothing. It returns the number, status, period, the participant goal, the bonus cap of the participant (`limitAmount`, the per-participant limit, null when none), the nearest deadline (end of the current settlement period) and the same turnover progress; no scale, program limit, budget, scope or other participants. Before the start and without a fact the progress is null. The turnover is the partner's (all its counterparties), as in the agreements. The portal shows it on the account page and on the bonuses page.

## Mass programs (#486, ADR-010 stage 3, first slice)

One `rebate_program` serves many partners; there is no copy of an agreement per participant. Migration
`1791806400000-rebate-program`, sequence `mivend_number_seq_rebate_program` (type `rebate-program`), journaled entities.

- `rebate_program`: uuid, number, version, template (`rebate-program-turnover` v1, definition `kind: 'program'`, which also lists
  the allowed goal kinds, budget policies and joining modes as data), currency, period, settlement interval, metric, scale
  (rate on the whole turnover), `limitPerParticipant` and `limitProgram` (null = explicitly none), goal kind and figure,
  base period and zero-base flag (enforced at joining, see "Base period and zero base"), `budgetPolicy` (required, stored), status
  draft, active, suspended, ended. Only a draft is edited in place.
- Participant rules are an `applicability_scope` with `ownerType = 'rebate-program'`, owner uuid the program uuid, subject
  `partner`, saved through the existing `saveApplicabilityScope` (fixed or dynamic, exclusions). Activation needs the scope.
- `rebate_program_participation`: unique by program and partner; program version, fixed base and goal amount (the goal copied at joining, see "Goal"), the partner commitment link, joining mode `manager`, joined at, status joined or exited, exit date. An exit stores the date only.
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
  counts the larger of accrued and settled. `forecast-only` never caps. `cut-proportionally` accrues without the program
  budget; a settlement pays the participant `earned x min(1, budget / (earned of all participants))` (cumulative, rounded
  down), never more than the budget minus what the others were paid, and nothing already paid is clawed back. A
  settlement of such a program cannot be recalculated in review (`BASIS_UNAVAILABLE`).
- All accruals and settlements of one program run under the lock `rebate-program:<uuid>` (also join, exit, status), so
  the budget cannot be overdrawn by parallel writers. The turnover is read under the lock, one participant at a time.
- The ERP `ready` event of a program settlement carries the participation uuid as `agreementUuid` and the program number
  as `agreementNumber`.
- The settlement registry, the settlement card and the partner card history show program settlements with the program as
  the source; the partner is the one of the participation.
- Client view and application: section "Client portal of mass programmes".

A client's acceptance of programme terms is mivend's own step (portal acceptance, or recorded by a manager with `RecordRebateAcceptance`); Work has no kind for it, for a monthly-report confirmation or for an offset act, and none is planned there (Work, 2026-12-22).

- **Goal kinds (6.45.0).** `threshold`: one figure of the programme. `commitment`: each participant links a partner
  commitment in money of the programme's currency and period (its target is copied). `agreed`: a figure typed per
  participant. The last two refuse a programme figure and require their own at joining (`GOAL_COMMITMENT_REQUIRED`,
  `GOAL_AMOUNT_REQUIRED`), rejoining included. Migration `1791822000000-rebate-goal-kinds` adds them to the built-in
  programme templates.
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
- **Participant base and goal.** `goalAmount` of a participation is typed by a manager. The base follows "Base period and zero base".
- **Automatic joining (#486, best option taken 2026-12-22).** A template may list the joining mode `automatic`. The daily task
  `rebate-program-auto-join` (central, 05:30) joins every active partner that matches the rules of an active program of such
  a template (`RebateProgramAutoJoinService`, same checks as a manager join: scope, overlap, base period) with
  `joiningMode = 'automatic'`, no approval. Only a program with the single threshold goal and no acceptance is joined this
  way (a goal of the partner's own or a contractual acceptance is never replaced); anyone who ever had a row, an exit or
  a declined application included, is never joined again. One partner that fails (lock timeout, bad data) is logged and counted and
  the run goes on; the task then ends red. The cost is partners without a row times automatic programs per day; the page
  skips nobody who is outside the rules, so a very large partner base would need a scope-side list. An unknown scope or base waits for the next run, a refusal
  (outside the rules, overlap, zero base) is a skip.
- **Base period and zero base (#486, owner: best option taken 2026-12-22).** A program with a base period (before its own
  period) fixes each participant's `baseAmount` at joining from the sales fact of that period, over the program's rules;
  it is not retyped and not recomputed. A typed base is refused (`BASE_FROM_FACT`), an unknown fact fails closed
  (`BASE_UNKNOWN`), and a partner with no sales in the base period joins only when `zeroBaseAllowed` is set
  (`ZERO_BASE_NOT_ALLOWED`; the base is then 0). A program without a base period keeps the optional typed figure. The base
  is information and a goal reference in money: the scale still decides the payout, and a kilogram (volume) program takes no
  base period (`BASE_PERIOD_NOT_FOR_VOLUME`). No migration.
- **Join and exit dates.** Joining needs a program whose period is not over; the scope check runs under the program lock; an exit date must lie between the join date and the program end.
- **Rejoining after an exit (6.45.0)** is a new application with a new approval; progress is not restored.
  `joinRebateProgram` of an exited partner adds a participation row in status `approval` (only rows that are not `exited`
  are unique per program and partner) and queues `rebate.participation` (documentId the participation uuid,
  documentVersion the attempt). Approved makes it `joined` unless the program has ended or another rebate now overlaps;
  anything else makes it `declined`, and applying again files the next attempt on the same row.
  `countedFrom` (today, or the program start) is the first day of turnover; settlement periods stay those of the
  program. It must be after the exit date (`REJOIN_TOO_EARLY`), so no day is counted twice. The old row keeps its own
  settlements. `limitPerParticipant` is per partner per program: each participation may book only what the partner's
  other participations have not taken (larger of accrued and settled), and `concessionEstimate` of the request is that
  remaining limit. Pending and declined rows accrue nothing.
- **Withdrawing a pending rejoin.** `exitRebateProgram` of a participation in status `approval` makes it `declined` and
  cancels its request (a queued one never leaves; a delivered one is cancelled by the sender task, migration
  `1791823000000-rebate-request-cancel`). A late decision is ignored; applying again files the next attempt.

## Paid base and overdue-debt hold (#484)

- **Only paid goods count.** The fact of a turnover or volume rebate (steps, accrual, settlement, progress) is the paid
  part of the shipped sales. A sale is paid per sale, not per order, by the settlement ledger: the existing debt ageing
  (`AGING_CTE`, oldest debt closed first) gives each sale document the share of its entries that is no longer open; a payment entry that names its order (order link of a payment-type document, from the payment's deal) first pays the sales of that order, oldest first, capped by the sales, a refund of the linked payment takes it back, an overpayment and every unlinked payment stay in the oldest-debt pool (`PAID_AGING_CTE`); a payment link carries the sign of its entry (negative on a payment) and is read by magnitude;
  `RebatePaymentsAdapter` (plugin settlement) registers it in `RebatePaymentPort`. The fact port takes the sales lines of
  the window, and the unpaid part (`unpaidAmount`, kilograms and money for volume) is cut off the analytics figure.
- **Owner-open details (decided here).** A partly paid sale counts by its paid fraction; a return lowers the sale it
  names and the fraction applies to what is left; a sale the ledger has no customer-contract entry for counts as unpaid;
  the steps follow the paid turnover too (shipped is not the achievement base); growth rebates keep the shipped turnover,
  because their base is fixed from shipped sales; without a registered payment source (no ledger) every sale counts as paid;
  lines or ledger unreadable is an unknown fact, never the shipped figure.
- **Overdue debt holds the bonus.** While the partner has overdue debt in the settlement currency, a settlement is kept
  (calculated, reviewable) but is not sent to approval: `submit` refuses with `OVERDUE_DEBT` and the settlement card
  carries `sendBlockedReason = OVERDUE_DEBT`, so the manager sees why. The check is live, so the hold lifts by itself once
  the debt is paid; an unreadable debt holds too. Debt that falls overdue after the period end also holds (no snapshot is
  stored). Closing a debt with the bonus (offset) is #518, not built.

## Client portal of mass programmes

- `rebateProgramsForMe`: the latest participation per published programme when that participation is published (`joined`, `approval`, `declined`, `exited`), until 365 days after the programme ends, with scale steps and settlements of the partner's published participations. Progress is shown while joined.
- `rebateOpenProgramsForMe`: published active programmes whose participant rules match the partner (`unknown` hides) and that the list above does not show; `canApply` is false for a programme with a goal per participant (manager only). An internal participation that was left counts as never taken.
- `applyForRebateProgram(programUuid, comment)`: a first joining or a rejoin, filed as `rebate.participation` with the partner's responsible manager as initiator; the row is published to the client and has `joiningMode = 'client'`. The join rules and locks are those of the manager. The client gets `rebate.NOT_FOUND`, `PROGRAM_NOT_ACTIVE`, `PROGRAM_ENDED`, `REJOIN_TOO_EARLY` or `UNAVAILABLE`; overlap, scope and internal reasons are not named.
- Initiator: the partner's responsible manager, refused when that manager is a head (`employee_manager` lists them as a direct manager), since Work would skip their approver step. After a declined application the client waits 24 hours (`REAPPLY_TOO_SOON`; `reapplyAfter` tells when).
- Not offered for self-service: programmes with a goal per participant (`agreed`, `commitment`). Since Work 6.46.0 a first joining is sent without `previousExitDate`.
- An acting session (staff as the customer) can neither accept terms nor apply.

## Client acceptance of program terms (A1, ADR-010 "if the terms need acceptance")

A program carries `requiresAcceptance` (default false, set in the draft with `saveRebateProgramDraft`, fixed once approved like every other term) and the integer `termsVersion`, which is the program `version`: it rises each time a refused program returns to a draft, so an acceptance is of one approved text. The approval filing does not carry the flag yet.

- `rebate_program_acceptance` (migration `1791811100000-rebate-program-acceptance`, sequence `mivend_number_seq_rebate_acceptance`): uuid, numeric `number`, program, partner, `termsVersion`, `channel` (`client` or `manager-on-behalf`), the signer name as written at the time (customer or manager), the customer id or manager user id, `acceptedAt`, optional note. Unique per program, partner and version; never updated. It is a record of a consent, numbered like the other registers and excluded from the change journal (the row is its own history).
- Gate: a participation of a program that requires acceptance and has no acceptance of the current `termsVersion` is not accrued (the run counts it in `skipped` and `termsNotAccepted`) and is not settled. The acceptances of a program are read once per accrual or settlement pass and shared by its participations (a stale copy only skips a participant until the next pass, because acceptances are never withdrawn). Turnover is recomputed whole from the participation start, so the first accrual after the acceptance books the period from its start and the next settlement run settles every due period; the acceptance date never cuts the period. Nothing is retroactive the other way: booked slices stay.
- Version rise: a participation stops accruing under the new version until it is accepted. Approved terms cannot change in place, so today a rise happens only before activation; the gate already checks the current version for when an approved program can be edited.
- Shop API (`Permission.Owner`, the partner of the signed-in customer's counterparty today, as the other rebate queries): `rebateProgramsForMe` adds `requiresAcceptance`, `termsVersion`, `acceptedTermsVersion` (highest accepted, null if never) and `needsAcceptance`. `acceptRebateProgramTerms(programUuid, termsVersion)` returns the acceptance; a repeat returns the stored row (one effect, also for parallel calls: the program lock serializes them and the unique index backs it). Refused with `rebate.NOT_FOUND` when the program is not running, not published to the client, the participation is not joined or not published, or the partner is another one; `rebate.ACCEPTANCE_NOT_REQUIRED`; `rebate.TERMS_VERSION_CHANGED` for a stale version (the client reloads and shows the new terms).
- Who may accept: any signed-in portal user of a counterparty of the partner (`Permission.Owner`) accepts on the partner's behalf, not only a designated signatory; the name is recorded. Owner decision 2026-12-22: the client's manager or the partner's owner may also accept on behalf of the client, recorded as `manager-on-behalf` with the confirming document; no stricter signatory rule.
- Admin API: `rebateProgramAcceptances(programUuid, partnerUuid, take)` (`ReadRebate`, `ReadPartners`, partners of the caller's hierarchy) and `recordRebateProgramAcceptanceOnBehalf(programUuid, partnerUuid, termsVersion, note)` (`RecordRebateAcceptance`; works for a running program with a joined partner whether or not it is published). The participation view carries `acceptedTermsVersion` and `needsAcceptance`.
- Not built: the Shop and manager screens (other sessions); the signed-paper variant, which a program can later also require through the required-signed-document rule; withdrawing an acceptance.

## Assortment metric ("bought N of M")

- Terms: 1 to 30 items (product, brand or category by ERP id) and a target N; one rate, no money goal. The scale is a single step with threshold 0, so accrual and reversal reuse the turnover path.
- An item counts when its net shipped quantity over one settlement interval is above zero, inside the document's scope and the partner's counterparty links. Target met: rate x turnover of that interval; not met: nothing. Analytics error or over the call limits: unknown, nothing is booked.
- Each interval is judged alone and a settled interval is not judged again: a later return lowers the interval it is dated in.
- Settlements and accrual slices keep `assortment {met, total, target}` (`met` = items bought).
- Approval requests (contract 6.31.0) send `assortmentItems` (`id` = ERP id) and `assortmentTarget`; a settlement request sends `assortment` counts.

## Growth metric ("growth over a base")

An agreement or a program can pay for growth of the turnover over a base. Owner decisions of 2026-12-15. A program stores the rule once (`rebate_program.growth`, same terms: base source and minimum base, template `rebate-program-growth`, one threshold goal kind, no money goal); every participation has a base of its own, fixed per interval by the same service, keyed by the participation uuid, and the Work request carries the rule as `rebateProgram.growth.comparison` (`previous-period` or `year-ago`, contract 6.30.0, no contract change). The program progress of a participant shows no growth base yet (the settlement path judges it). The contract has no minimum-base field, so the minimum is written into `zeroBasePolicy` for the approver. A participant who counts from a later day (rejoin) or leaves early is compared over the same days: the base period is derived from the counted days only (the interval start moved to `countedFrom`, the end cut at the exit date), so a partial interval is not set against a full base. A first joining has no later counting day, so it is judged over the whole interval like everyone.

- **Agreed in advance** and stored in the approved version (`rebate_agreement.growth`): the source of the base, `year-before` (the same interval a year earlier) or `previous` (the stretch of the same length right before the interval), and an optional minimum base. The scale thresholds are whole percents of growth (at least 1), the rate applies to the whole turnover of the interval. No money goal. A source whose base would reach into the interval it judges (for example a year before for an interval longer than a year) is refused (`BASE_PERIOD_OVERLAP`).
- **Formula.** Growth is judged per settlement interval, like an assortment: base = turnover of the source period (same scope, rules and counterparty links as the fact); the effective base is the larger of it and the minimum base; a step is reached when the turnover is at least `effective base x (100 + threshold) / 100`, rounded up to a unit. The rate of the highest step reached is paid on the whole turnover of the interval, so the growth scale is turned into an ordinary turnover scale over the fixed base and accrual, limit and overlap code stay the same. Nothing paid before is subtracted (each interval is judged alone).
- **The base is fixed after the interval ends** (variant B), when returns and counterparty transfers are counted. During the interval and until the settlement run reads it, the base is unknown: progress says "not known yet", never zero, and no base number is shown. Growth is not accrued in slices (the run returns `unchanged`); money appears with the settlement.
- **Fixing.** The settlement run reads the turnover of the source period through the same port once and stores it in `rebate_growth_base` (unique by agreement and interval, with the data date and the source), and copies it to the settlement as `baseFigure`. A repeat or parallel run reuses it (the partner and agreement locks serialize, the unique key backs it). It is never recomputed; a recalculation at review reuses it unless the manager ticks "read the base again" (`recalculateRebateSettlement(rereadBase: true)`), which replaces the stored figure with a fresh read. An unknown source makes the settlement wait (log "waits"), never a zero base.
- **Zero or no base.** An effective base of zero or below pays nothing (state `no-base`), unless the agreement stores a minimum base, which then stands in for the base.
- **Settlement lines.** The lines are the sale lines of the interval and the amount is spread over them as for turnover. **Recovery**: a return naming goods of the latest settled interval recalculates it without the returned goods on the stored fixed base (never a recomputed or net base), at the rate of the highest step then reached, and withholds the difference from what was paid (`docs/rebate-settlement-lines.md` "Growth").
- **Overlap.** Growth is a different metric from turnover, so only the goods, period and counterparty guard applies: growth beside a turnover rebate of the same goods and period is refused with `OVERLAP`. Two growth documents of one partner with overlapping periods always clash.
- **Client view.** The terms (formula in words, source, minimum base, steps in percent) and the current turnover; the base figure and growth percent only after it is fixed (never a number before), never cost or margin.
- **Template.** `rebate-growth` is in the catalog as a draft like `rebate-assortment`; `growth` is now a calculated metric, so the permitted role can publish it.
- **Approval (Work).** Since Work 6.37.0 (pinned) a growth agreement is filed: `growth.basePeriod`, `baseFixedAfterPeriod: true`, `minimumBase`, the ladder `stepsPercent` and `judgedPerInterval: true`, with an unknown concession estimate (the route goes to the highest level), and a growth settlement carries `baseFigure` (the fixed base, a human source phrase, the data date). It failed closed with `CONTRACT_REJECTION` before. See `external-approvals.md` "Growth rebates".
- Tests: `rebate-growth.test.ts` (unit), `rebate-growth.int.test.ts` and `rebate-growth-review.int.test.ts` (real Postgres: no base during the interval, settlement on the fixed base, base kept after later data changes, zero base and minimum base, unknown source waits, parallel runs, turnover beside growth refused, client view, recalculation reuse and re-read).

## Overlapping rebates (#503)

Two rebates of one partner that overlap in period and goods are forbidden outright; no approval lifts it (owner 2026-12-22). Everything about it is in [`rebate-overlap.md`](rebate-overlap.md).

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
       -> goal: a partner commitment of the same partner (link, target copied) OR a typed figure, never both
       -> accrual slices (no page: the agreement page shows progress, rate, step)
            -> settlement (own page per agreement and period)
                 -> ERP document (transfer status, ERP id, note on the settlement page)
mass program -> participation of a partner (no page yet; joined from the program, not copied per partner)
applicability scope -> belongs to a program or a special term (no page yet; edited by the scope builder)
```

- The agreement stores the partner commitment by `uuid`; the link opens the commitment page of the partner.
- A settlement belongs to exactly one agreement and period; its page links back to the agreement and the partner.
- Entries without a page are text in the block until their pages exist.

## Mechanism templates (ADR-010)

Entity `MechanismTemplate`, table `rebate_template` (kept, so documents keep their references). Portal: Commercial terms, Setup, Templates (`/commercial-terms/templates`); compatibility rules, limits, slice catalogue and applicability scope sit beside it.

- One row per version, each with its own uuid; versions of a template share `key` and the human `number`.
- Status `draft`, `published`, `retired`. Only a draft row is edited. At most one draft and one published version per key (partial unique indexes plus an advisory lock). Publishing retires the version published before it.
- Retire withdraws the whole template from new documents. Documents keep the version they were made from.
- A rebate draft on a superseded version has to pick the current one before it can be saved or submitted; `rebateTemplates` lists superseded versions with `current: false`, so existing documents keep their name.
- Rights: writes and drafts need `ManageCommercialSettings`; `ReadRebate` reads published and retired versions.
- Admin API: `mechanismTemplates`, `mechanismTemplate`, `mechanismTemplateOptions`, `create…`, `updateMechanismTemplateDraft`, `publishMechanismTemplate`, `createMechanismTemplateVersion`, `retireMechanismTemplate`.
- The built-in catalog (`templates/mechanism-template-catalog.ts`) is seeded once per key. Rebate templates whose metric no accrual calculates cannot be published.
- Read by rebate agreements and programs: metrics, intervals, goal kinds, budget policies, joining modes, the maximum rate, allowed roles and field rules. Not read yet: control level; compatibility is not read, because an overlap is refused outright (`rebate-overlap.md`); special terms and marketing activities read the published version of their own kind (`docs/special-terms-and-marketing.md` "Templates").

### Template terms in agreements and programs

- Allowed roles: saving or filing a document from a template needs one of its roles (`ROLE_NOT_ALLOWED`); no role listed means everyone with `ManageRebateAgreement`; a superadmin passes. `RebateTemplate.usable` tells the form.
- Field rules (`templates/document-terms.ts`, issues `TERM_<FIELD>_<REQUIRED|FIXED|BELOW_MIN|ABOVE_MAX>`), checked on save and again on filing: interval, rate of every step, goal figure, commitment (agreement), limits. A locked or hidden field takes the default when left empty and refuses another value; money defaults and ranges are minor units; "no limit" is refused when the limit is required or has a maximum.
- Not enforced: `basis` (no such field on the documents), `period` and `scope` beyond what every document already needs. A linked partner commitment satisfies a required goal, and its copied target obeys the goal range (`TERM_GOAL_<BELOW_MIN|ABOVE_MAX>`, checked on save and on filing).
- Scope: a program's participants (`purpose` main) and an agreement's goods and counterparties (`ownerType` rebate-agreement, purposes `goods` and `counterparties`, optional) are edited in the forms by the scope builder (needs `ManageCommercialScope`). Both are fixed once the document leaves the draft (`SCOPE_OWNER_LOCKED`). The agreement card shows them read only.

### Turnover under a scope

Every reader of the turnover names the document it reads for, and the saved scopes become a filter (`rebate-turnover-filter.ts`, built by commercial-scope, applied by analytics):

- Agreement counterparties: only the partner's counterparties that match count. Goods: only the matching sales lines count.
- Program: a participant counts only while it matches the program scope. A participant definitely outside it is not participating: nothing new is accrued (`skipped`), nothing already booked is reversed, and what was accrued is still settled: a period due while it is outside pays the accrual slices dated up to the period end, less what was paid, and the program page and the partner card say so (`rebateProgramOutsideScope`, `RebatePartnerProgram.outsideScope`). When membership cannot be computed the turnover is unknown.
- Goods conditions the sales service can filter by: products, brands and categories, included or excluded, and a fixed (frozen) list of at most 10000 products. A name condition, `not in` as an inclusion, two conditions of one kind that must both hold, more than 20 alternatives or a value without an ERP id make the turnover **unknown**, never the whole turnover.
- Approval request: the Work contract of `rebate.agreement` takes the counterparty count (`scopeSize`) and the included brands and categories (`facts.brandIds`, `facts.categoryIds`). It has no field for the scope conditions, exclusions or products. A goal that follows a partner commitment is sent in the fields the contract already has: `goalCommitmentId` is the partner commitment uuid and `goalCommitmentTarget` the copied target in minor units of the agreement currency (with `goalAmount` null); a typed goal is `goalAmount` alone.
- Approver facts (contract 6.34.0): `rebateAgreement.approverFacts` carries `agreementNumber` (the document number), `belowFloorAllowed` (the agreement column of the same name, default false, set in the draft input `belowFloorAllowed`; no manager form control yet), `plannedEffect` (the `facts.concessionEstimate` in minor units, `null` when it cannot be estimated, never zero) and `hasCommitments` (a linked partner commitment as the goal, or an effective partner commitment still in force). The link of the agreement is the request `documentUrl` (`/commercial-terms/rebate-agreements/<uuid>`).

## Owner decisions of 2026-12-22 (closed, never re-ask)

- **Settlement per organisation (#501):** one settlement per organisation of the partner's covered contracts, allowed only if it never overpays: the rate comes from the whole agreement turnover and the payout is split by each organisation's paid share, so the parts sum to one common settlement (pinned by a test).
- **Enabling date:** the policies (#463) and the two notifications are on from 2026-12-28, when retro-bonuses start to be tried through employees.
- **Another counterparty's purchases:** the recipient may be credited for the partner's other counterparties named in the agreement scope; never for another partner's (owner, 2027-01-01).
- **Below the floor (2026-12-23, #529):** an agreement and a program each carry `belowFloorAllowed` (program column added with migration 1791856000000; draft input and read on both). While a partner has a live agreement with the attribute (`active` or `suspended`, which is still in force, period running), `RebateBelowFloorService.partnersAllowing` names it and the floor of its counterparties reserves no rebate step (the floor service skips them through `BelowFloorExemptionService`, which also covers discount grants). Other partners' counterparties keep their reserve. A program's flag lifts the reserve the same way for the partners that joined it (`joined`, program `active` or `suspended`, period running). Funding is two information fields on both documents, `fundingOwnPercent` and `fundingSupplierPercent` (0..100, at most two decimals, two stated shares make 100; issue `FUNDING_INVALID`); they change no price, no accrual and no booking. The form always sends both shares and a save without them clears them (unlike `belowFloorAllowed`, which an omitted input keeps). The approver payload (Work contract 8.0.0) carries `belowFloorAllowed`, `plannedEffect` (`null` when unknown, never zero) and both shares in `approverFacts` of the agreement and the program.
- **Activities:** our own expense first; funding by a supplier is a separate sign, a receivable, booked in the ERP (debt correction or sale of services, not decided), and is not built.
- **ERP setup documents** (opening balances and other service documents) are never counted in retro-bonuses; an opening balance only feeds the starting debt of the paid ageing.
- **Test equipment stock:** not needed; the accrual proof runs on a partner with ordinary goods. A second partner may be made on the integration contour at will.

## Settlement over several organizations (#501)

The settlement stays one in mivend: one number, one approval, one limit and one "settled before"; only its publication is split. When the contracts of the agreement belong to several organizations, `rebate-settlement.ready` (and `recovery`) is sent once per organization, each a part with its own lines set:

- **Amount.** The amount of a part is the sum of the `rebateAmount` of its lines, so the parts add up to the settlement exactly and nothing is paid twice (a test pins the sum). A line belongs to the organization of its sale document (`settlement_document_entry`; a return follows its base sale). A line whose document has no single organization yet makes the whole settlement a recorded skip, built again by the hourly republish.
- **Identity.** `settlementUuid` of a part is a name-based uuid of the settlement uuid and the organization, `settlementNumber` is `<settlement number>-NN` (NN in the order of the organization ids). The event adds the optional `parentSettlementUuid` and `parentSettlementNumber`; a one-organization settlement has none and keeps its own uuid and number, so nothing changes for it. A recovery names the part of the linked settlement of the same organization. `factBase`, `ratePercent` and `settledBefore` stay those of the whole settlement.
- **Contract.** The recipient needs a contract with every organization of a part, else the settlement is skipped with that reason.
- **Answers.** The ERP answers (`accepted`, `rejected`, `posted`) are keyed by the part uuid and stored in `rebate_settlement_part`; the settlement status is the roll-up: posted when every part is posted, rejected when any part is rejected, accepted when every part took it. The ERP document ids of the parts are in the parts; the settlement shows the first and the numbers of all. A staff resend of a refused settlement resets and copies the last set of the refused parts only; a part the ERP accepted or posted is never sent again. A document whose lines pay nothing is not sent, so its `-NN` is skipped. The uuid of a part is the SHA-1 of `rebate-settlement-part:<settlement uuid>:<organization id>` with the version-5 and variant bits set.


**Currency of the recipient contract.** The ERP rejects a settlement whose currency differs from the contract's. A recipient contract is taken when its currency is unknown or equals the settlement currency (main contract first); when contracts with the organization exist but none fits, the settlement is skipped with "no contract in the currency of the settlement", distinct from "no contract with the organization".

## Recovery after a return runs by itself (2026-12-22)

A return of goods shipped under a bonus programme is withheld without a person and without thresholds: the daily task `rebate-settlement` (07:00, central only) runs `settleAll`, which creates the due settlements and the recovery of the returns of settled goods, and sends the unsent ones. The twice-weekly accrual task no longer carries it alone. Tests: `rebate-recovery.int.test.ts` (reclaim, repeat and parallel runs create one recovery, an ended agreement still withholds).
