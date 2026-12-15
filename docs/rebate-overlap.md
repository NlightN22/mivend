# Overlapping rebates of one partner (#503)

Owner decision (2026-12-15): rebates follow the compatibility strategy of price discounts (`docs/pricing.md` "Commercial policies"):
the largest benefit by default, stacking, priority and the cap on the total rate by policy. Two rebates of one partner that overlap
in period and goods are **forbidden by default**; an overlap is allowed only through a separate approval that shows the total payout.

## Default: the guard

Filing or activating an agreement and joining a program is refused with `OVERLAP` while another live rebate of the partner
(approval, active or suspended; an agreement or a joined program) overlaps in period, goods and counterparties; an unknown scope
counts as overlapping. Two agreements with the same metric and overlapping periods always clash; growth and turnover are different metrics, so they clash only through goods, period and counterparties (a growth competitor in an approved overlap counts once its base is fixed, `rebate.md` "Growth metric"). Code: `rebate-live-overlap.ts`,
`rebate-scope-overlap.ts`. A clash is lifted only when an **approved overlap approval holds both documents as they are now**.

## Overlap approval (`rebate_overlap_approval`)

- Filed by a user with `ManageRebateAgreement` from the agreement card (the button appears next to the `OVERLAP` refusal) for one
  document; the server builds the set: the document and every live rebate of the partner it clashes with. The record freezes each
  document (number, version, period, scale, limit, template maximum rate) and a `stamp`, an md5 of the whole document row except
  identity, state and bookkeeping (`id`, `uuid`, `number`, `status`, timestamps, `approvalRequestId`, `publishedToClient`,
  `createdByUserId`). So it covers currency, period, settlement interval, metric, assortment terms, scale, limit, goal figure and
  goal partner commitment and its copied figure, recipient, scope reference, template version, version, and any payout column added later. Filing the approval first fixes the
  recipient of the draft (`RECIPIENT_REQUIRED` when none can be named), because the recipient is set at filing and would otherwise change
  the fingerprint. A program is fingerprinted as the program (the partner's own participation, with its goal, base and recipient,
  does not exist yet when the overlap is approved, so those are not covered). For both, the version of every applicability scope of the document
  (goods and counterparty conditions). A document changed afterwards is not covered and needs a new approval
  (`rebate-overlap-stamp.int.test.ts` changes each field in turn).
- It shows the **total payout**: the sum of the maximum amounts (agreement limit, program limit per participant); unknown, never zero,
  when any document has no maximum or the documents have different currencies (never a sum across currencies).
- The policy: `largest-benefit` (default), `stacking`, `priority` (the listed order, then by number) or `cap` (stacking with a
  required ceiling of the total rate). The ceiling is the lower of the chosen cap and the template maximum rate of every document
  (`RATE_ABOVE_TEMPLATE_MAXIMUM` now also bounds the total). The template maximum always applies, in every policy; the approver sees the policy and the total payout, the template maximum is a property of the template. The strategy names are those of `CompatibilityMode` of the commercial
  policies; the published price policy is not read for rebates (the policy is chosen in the approval the approver sees).
- Statuses: `approval`, `approved`, `rejected`, `cancelled`, `superseded` (a newer approved one holds a shared document, or a document
  changed before the decision). One approved overlap governs a document. Filing takes `rebate-partner:<uuid>`; a second open request
  for a shared document is refused (`ALREADY_REQUESTED`).
- Numbered from the sequence `rebate-overlap`; every error is `rebate.OVERLAP_<CODE>` (`NO_OVERLAP`, `POLICY_INVALID`, ...).

## Calculation

Accrual, settlement, the recalculation at review and the recovery of returns call `RebateOverlapShareService.adjust` after the
document's own cumulative amount is known. With a governing approved overlap the amounts of the live documents of the set (each
measured on its own scope and window) go through `applyOverlapPolicy` (`overlap/rebate-overlap-policy.ts`, pure):

- largest benefit: only the document with the largest amount counts, the others get 0 (a tie goes to the lower number);
- stacking: all count; priority: the first document in the order with an amount above 0 counts;
- the cap: the total is cut to `cap % x the largest turnover base` of the set, in proportion, rounding units in document order.

The document is treated as a whole: the policy competes the cumulative amounts of the documents, not the goods inside the overlap
(a lower bound on the payout, never above the sum). A competing document with an unknown fact makes the share unknown: nothing is
booked or settled until it is known. The decision (policy, cap, target and share per document) is stored as `overlapTrace` on the
accrual slice and on the settlement, so the amount can be reproduced. Repeat runs are idempotent (the delta against what is booked).
Accrual, settlement and review take `rebate-partner:<uuid>` before the document lock, the same order as filing and joining.

## A paid amount is not revoked (decision of the producer)

The winner of largest benefit and priority can change in the middle of a period. For what is **not yet settled** the share is
recomputed on every run, and the accrual follows the current winner (the delta may be negative, a linked reversal). For what is
**already settled** (calculated, confirmed or sent) the decision of that interval is frozen: `freezeSettled` keeps every document at
least at the amount it was settled (adjustments and recoveries included), and takes that cost from the documents still above their
settled amount, in proportion, so the set pays no more than the policy result (if more than the policy result is already paid, the difference stays paid) and an overlap policy change never takes back a paid
bonus. No recovery is created for it. The new winner is paid only the rest, in later intervals. The review recalculation takes the same
share, so its `max(0, ...)` does not hide a negative amount: a share is never below what was settled. Known limitation: a paid
bonus stays paid when the winner changes; the owner may later ask for a reclaim. An assortment document is judged per interval and has
no frozen floor. Tests: `rebate-overlap-frozen.int.test.ts` (a winner settled, then overtaken; repeat and concurrent runs) and the unit
tests of `freezeSettled`.

## What is built

Built: the guard lifted by an approved overlap, the record, the policy and the calculation with its trace, the filing and decision
services, the manager card (request, policy, total payout, list of overlaps on the partner card), and the sender and result handler
for the Work kind `rebate.overlap` (contract 6.36.0, `docs/external-approvals.md`): a filing queues the request in the outbox, the
result calls `RebateOverlapService.applyDecision` (approved, rejected, cancelled). There is no local sign-off, and a self-approval is
skipped by Work. Where the approval service is not configured the filing fails with `APPROVAL_UNAVAILABLE`, nothing is stored and the
overlap stays refused (fail closed).
