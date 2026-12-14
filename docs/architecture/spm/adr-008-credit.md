# ADR-008: Credit management

Date: 2026-12-09. Status: basic principle agreed; extensions need a separate design.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Agreed concept

The current mechanism stays until the separate specification below is approved: one shared credit pool of the counterparty across all contracts; separate settlements per contract do not cancel it. Contracts and debt stay on the counterparty; the partner is not a legal debtor.

Owner decision (2026-12-09): the control level for managers and heads is the partner total across all its counterparties, for the amount and for the payment term in days. It is an explicit figure, not a sum and not optional, and it changes only through approval.

| Level | Amount | Payment term (days) |
|---|---|---|
| Partner | Explicit total limit, mandatory | Explicit term, mandatory |
| Counterparty | Limit up to the partner level | Term up to the partner level |
| Contract | Optional narrower limit | Optional narrower term |

Caps run partner >= counterparty >= contract, separately for the amount and for the days; a lower level never exceeds the level above, except that the initial partner term clamped to 180 days can sit below a counterparty term (see the known consequence below). When a change of contract limits would exceed a higher level, the form says so at once and the approval request carries the change of that higher level too. When an obligation is accepted, all applicable limits are checked; the sum of partial limits may exceed the shared one, the sum of actually accounted obligations may not. Until the partner entity carries the two figures, the counterparty is treated as the top level.

Storage: two explicit fields on the partner, the limit amount and the term in days, written only by the credit-change approval, never edited by hand.

One system exception, the initial value: a partner created by the sync or by hand, and every existing partner with both figures empty (one-time backfill, admin mutation `initPartnerCredit`, `ManagePartnerStructure`, whole-company scope), gets the figures once from its contracts. Limit = sum of the credit limits of the active contracts not controlled individually of the partner's open counterparties (numeric values only, in minor units); term = the largest term of the active main contracts of those counterparties. A figure that cannot be computed stays empty (never a zero limit invented); the two are set independently. A largest term above 180 days is written as 180, because ERP terms above it are placeholders, fixed by hand later. Known consequence: the partner term of 180 is then below a counterparty term above 180; the cap check judges only a request that raises the counterparty term, and then reports `PARTNER_TERM_EXCEEDED` by the difference to 180, while requests that keep or lower it pass. A partner whose contracts carry no limit, or that has no active contract, is a prepayment partner in the business sense and stays without figures; in the cap check an empty partner figure means no cap (the counterparty stays the top level), and whether an empty figure blocks credit orders, like the difference between absence and an explicit zero, is a separate specification; the partner limit is the sum of its counterparties' credit pools, a pool being the sum of the active contracts' limits not controlled individually (`poolOf`). The write only touches an active, not retired partner whose two fields are still empty and that has no `credit-init` log row yet, so an approved figure is never overwritten and a figure cleared later stays cleared; the limit is a snapshot of the contract limits at that moment, never refreshed by design; a partner with more than 100 active contracts keeps empty figures (a warning is logged, creation never fails); every batch leaves one `credit-init` structure log row listing the partners. Afterwards only the credit-change approval changes the figures: the partner request `partner.credit-change` (`docs/external-approvals.md`, "Partner credit change approvals"; Work contract 6.18.0); the service decides who approves, mivend names no approver, and an initiator who is the approver is approved automatically by the service. The sum of the contract limits satisfies partner >= counterparty >= contract at once.

Correction of initial figures written while a non-credit contract type still counted (#492): admin mutation `recomputePartnerCredit(dryRun, afterPartnerId)` (`ManagePartnerStructure`, whole-company scope), run by a person after the release, never automatically. It meets only active, not retired partners that have a `credit-init` log row, no `credit-change` row and an open counterparty with a non-credit contract, and applies the init formula to today's contracts. Figures are only lowered or emptied, never raised (`keptHigher` counts the partners where today's contracts give more). Both figures may become empty, which means no cap, the same as for a partner initialised now; the `credit-init` row keeps the backfill from refilling it. A partner over the contract ceiling is left as it is. Each change takes the membership lock, the partner lock of the approvals and the row lock, and leaves one `credit-init` log row with the old and new figures. A call handles at most 50 batches of 200 partners; when `hasMore`, pass `nextAfterPartnerId` as `afterPartnerId`. A direct database write of the figures leaves no log row and cannot be told apart, so read the dry run first.

## A separate specification is required before extensions

Define the composition of exposure (debt, order reserves, posted shipments, payments), prevention of double counting, currencies, overdue amounts, absence of a limit versus a zero limit, deferral, atomicity of parallel operations, reservation term, idempotency, exception approval, audit and the source of truth. Define the effect of a partner composition change under an active shared limit. Do not change the existing mechanism before checking the ERP and a separate approval of the specification.

## UX

A manager sees the partner level figures (amount and term), what is left under them and the reason for a block; the counterparty and contract levels are shown beneath. A limit change request goes through approval. The exact form and rights are separate.

## Acceptance of a future implementation

Two parallel orders do not exceed the shared pool; a contract limit restricts even with a free counterparty limit; a partner limit restricts the aggregate; cancelling an order releases the reserve exactly once.
