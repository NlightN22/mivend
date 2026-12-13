# Partner relationship state (ADR-006, epic #471 L-1)

The commercial state of a partner is computed, never typed: `new`, `active`, `declining`, `fading`, `lost`, `recovered`. It is separate from the administrative `status` of the partner. A manager records the reason and the action; the system computes the state.

Code: `packages/plugins/partners/src/lifecycle/`, migration `1791806700000-partner-lifecycle`.

## Method (a database row, a version)

`partner_lifecycle_method`: one row per version, exactly one `isCurrent`. A change of a parameter is a new version row; no editor exists yet, so the only version is the seeded one (ADR defaults, recorded as assumptions):

| Parameter | Seed | Meaning |
| --- | --- | --- |
| `windowDays` | 90 | purchase-activity window; positive net sales (returns subtracted) inside it make the partner active |
| `lostAfterDays` | 365 | no shipment for longer than this is lost; between the window and this, with no positive net sales in the window, is fading |
| `newWithinDays` | 90 | first shipment of the partner within this many days is new |
| `decliningPercent` | 50 | sales of the window below this percent of the window before it is declining (only when the earlier window had sales) |
| `recoveredHoldDays` | 90 | a partner that buys again after lost is recovered for this many days, then judged as any other |

Order of the judgement: no shipment in the history and no earlier state gives no state; no shipment with an earlier state, or older than `lostAfterDays`, is lost; no positive net sales in the window is fading; back after lost (or inside the recovered hold) is recovered; first shipment inside `newWithinDays` is new; below the percent is declining; otherwise active. Recovered follows only lost, not fading. Pure rules: `lifecycle-rules.ts`.

## Per partner, not per counterparty

Facts come from the analytics customer-base service per counterparty (the same source as the fading customers list: last and first shipment over a 730 day history, net amount in a window) and are rolled up per partner: latest shipment, earliest first shipment, summed sales of the window and of the window before it. A partner is therefore active when any of its open counterparties is. Two calls per batch (the window and the one before it). Counterparties without an ERP id are skipped. Nothing is written for a batch when the analytics service is not configured, too large or unavailable (never zeros).

## Stored data

- `partner_lifecycle_state`: one row per partner, current state, `since`, method id, facts of the last computation (facts are not exposed over GraphQL).
- `partner_lifecycle_transition`: append-only; from, to, date, method id and the facts it was judged by.
- `partner_lifecycle_record`: append-only manager record on a transition: reason (reference `partner_lifecycle_reason`, translated by code in the portal), optional action text, comment (each up to 2000 characters) and follow-up date (not in the past).
- Change journal: all five tables are excluded with reasons (derived, append-only audit, or seeded reference without an editor).

## Refresh and concurrency

`LifecycleRefreshService` walks partners by id in pages of 100, batches of at most 10,000 counterparty ids, reads the analytics service outside any transaction, then `LifecycleApplyService` takes `lockAggregates` over `partner-lifecycle:<id>` in one hash-ordered statement, reads the stored states under the locks and writes the states and transitions in one transaction. A repeat or a concurrent run makes no second transition (tested with six concurrent writers). Daily scheduled task `partner-lifecycle-refresh` (05:15, central only) and the mutation `refreshPartnerLifecycle` (`ManagePartnerStructure`, whole-company scope). A partner with more than 50,000 counterparties is skipped and counted.

## GraphQL and rights

- `partnerLifecycleStates(partnerIds)` (at most 200), `partnerLifecycleTransitions(partnerId)`, `partnerLifecycleReasons`, `partnerLifecycleMethods`: `ReadPartners`, inside the partner scope (a partner outside it answers like a missing one).
- `recordPartnerLifecycle`: `EditPartners` and the partner write scope.
- List filter `lifecycleState` of `partners` (operators eq, notEq, in, notIn, isNull, notNull) through the shared list filter engine.
- The state is a fact about the whole partner, shown to everyone who sees the partner; the amounts behind it are not exposed.

## Follow-up task (L-1b)

A record with a follow-up date becomes a Work task of kind `partner.followup` for the partner's manager (details, cancel rules and the outcome mark: `docs/external-approvals.md` "Partner follow-up task"). The assignee's `completed` or `not-needed` is stored on the record.

## Not built

- A method editor (a new version is inserted by a migration or by hand).
- The individual purchase cycle and seasonality (ADR-006 "later"); thresholds are defaults to be confirmed from data before rollout.
- Per-brand and per-site states.
