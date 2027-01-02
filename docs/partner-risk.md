# Partner risk level and blocks (#496, slice 1)

The partner owns both (ADR-008). Read needs `ReadPartners` and the partner scope; a partner outside the scope answers as unknown.

## Risk level

- `partner_risk_state`: `calculatedLevel`, optional expert level with an end date, `effectiveLevel` (low, medium, high). A partner without a row is low.
- A raise (`raisePartnerRisk`, right `ManagePartnerRisk`) applies at once and is always temporary: the end date lies within the duration rows `duration.min-days` / `duration.max-days` (defaults 7 / 90), a missing date takes `duration.default-days` (30). Missing or inconsistent duration rows refuse the raise (`PARTNER_RISK_DURATION_RULES_MISSING`).
- Lowering before the end is a person's decision (`lowerPartnerRisk`), never below the calculated or the running expert level. `partner_risk_state.expertSetBy` (`manager`, `security`) records who set the running expert level from the right `PartnerSecurityLevel`; a level set by security is lowered by any caller holding that right, not only the one who set it (`PARTNER_RISK_LOWER_SECURITY_RAISE`), a manager raise over it keeps `security`, and expiry or a lowering that drops the expert level clears it.
- The daily task `partner-risk-maintenance` (central) recalculates the calculated level from the threshold rows (`utilization.*`, `overdue.*` of `partner_risk_rule`) and ends due raises: the effective level returns to the calculated one with an event `expiry`. A recalculation never lowers the effective level; without threshold rows nothing changes. Running twice is one change. `recalculateAll` reads finance sequentially per active partner with no time budget (fine at about 3000 partners). A branch shows the level but never changes it: the task and every write run on central only.
- Every change appends `partner_risk_event` (source, reason, actor, from, to); all writes lock `partner-risk:<partnerId>` (`docs/concurrency.md`).
- The rule rows are data (`partner_risk_rule`, edited through `updatePartnerRiskRule`), not code constants. A value must be above zero and per figure `medium` must stay strictly below `high` (`PARTNER_RISK_RULE_INVALID`).

## Blocks (stop flag)

- `partner_block`: several may be active; a row is never deleted, removal fills `removedBy*`, `removedAt`, `removalReason`. Number from the sequence `mivend_number_seq_partner_block`.
- The level is derived, never typed: the right `PartnerSecurityLevel` is security; the partner's account owner is manager; an administrator whose reporting team contains the owner is head; anyone else cannot set one.
- Removal: a manager only their own; a head their own and those set by people in their team; security (any holder of `PartnerSecurityLevel`) any block, including one set by another security user (owner decision 2027-01-02; the journal keeps who and why); a block of a higher level is never removed by a lower one; a peer outside the subtree is not removable. The relation is re-checked under the partner lock.
- Enforcement: the order check `partner.blocked` (subject `order`, stage `cart`, default consequence `block`, editable policy row). The shop API refuses adding or raising a line and the moves into payment with `error.partner-blocked` while any block of the buyer's partner is active and the policy is enabled and `block`. An ERP-imported order is never judged; placed orders are untouched.
- Not in this slice: the inbound fact from the security service (needs a Work contract), credit behaviour driven by the level, reviews and triggers.

## Owner decisions (2027-01-02)

- Any holder of `PartnerSecurityLevel` may remove any block and lower any raise, including those set by another security user; the journal keeps who and why.
- Risk-level inputs and thresholds are accepted as starting defaults: credit-limit utilization medium from 70%, high from 90%; overdue share medium from 10%, high from 30%; the worse of the two; rows editable and journaled. Review after a month of real data.
