# Commercial scope (#480, ADR-010 stage 1a)

One managed catalog of slices (attributes) and one scope component that answers "who, where or what does a commercial
rule apply to". The design is `docs/architecture/spm/adr-010-commercial-terms.md` ("Slice catalog and scope builder").
Stage 1a delivers the catalog, the scope model, evaluation, preview and the per-criterion check. Pricing reads a scope
only for special terms and marketing activities (see Owners); it migrates none of the four existing rule shapes (discount rule, ERP setup document, retro-bonus rule,
discount grant); those move onto it step by step in later slices.

Code: `packages/plugins/commercial-scope`. Migration: `1791805400000-commercial-scope`.

| Part | Status |
| --- | --- |
| Slice catalog, versioned, synced from code at start | implemented |
| Criterion tree (AND/OR groups, include and exclude, explicit `all`) on the shared list filter engine | implemented |
| Dynamic and frozen scopes, history of every saved version, freeze and unfreeze | implemented |
| Preview (bounded counts, sample with reasons, data date) and per-criterion check of one subject | implemented |
| `evaluate` for rules: a saved scope on a batch of subjects | implemented (`ScopeSavedEvaluationService`) |
| Builder and preview UI | implemented; used by rebate programs, special terms and marketing activities |
| Migration of the four existing rule shapes | planned, one shape at a time |
| Aggregate slices backed by the analytics service (sales history, finance) | planned, with the first rule that needs one |

## Slices

A slice is code-owned: a key, the subject it selects (`counterparty`, `partner`, `product`, `order`), a context
(partner, counterparty, contract, territory, channel, product, order, sales history, commitment, finance,
organization), the value type, the allowed operators, a fixed SQL expression on the subject alias, the permission needed
to use it, the freshness (`live`, `daily`, `snapshot`) with its allowed age, and the meaning of a missing value.
The SQL is fixed text in `src/slices/`; a client sends only a slice key, an operator and a value, never SQL.

The table `scope_slice` holds the catalog metadata and `scope_slice_version` keeps what each key meant at each
definition version (append only). At start the catalog is synced under a lock: a changed definition gets the next
version, a removed one becomes inactive. A saved criterion stores the version it was written against.

First slices: counterparty (group, branch, price type, manager, region, member, partner, active, credit limit,
territory, channel, unreachable commitment), partner (member, status, group of its counterparties), product (member, brand,
category, name), order (total). Add a slice only when a rule needs it. The counterparty slices "territory" and "channel"
read the derived membership (the partner link meets the partner territory member, `derivedMembershipSql` of the shared
package): a counterparty is in the territories of its partner that have not ended. Known feature: a membership that starts
in the future already counts (a stored future-dated member counted before too); "member today" is a separate decision.

A counterparty group in any slice means the group and all its subgroups, each member counted once (`subtree`).

## Scope model

`applicability_scope` belongs to one owner (`ownerType`, `ownerUuid`, `purpose`, unique together) and has one
`subjectType`. The criteria are a tree in `scope_group` (operator AND or OR) and `scope_criterion` (slice key, version,
operator, value, `exclude`). At most 2 group levels, 30 criteria and 20 groups.

- **Exclusion wins.** A subject is in when the included tree matches and no excluded criterion matches, wherever the
  excluded criterion sits in the tree.
- **An empty scope is refused.** At least one included criterion is required; `all` (operator `all`, no value) is the
  explicit "every participant or the whole assortment". `all` cannot be excluded.
- **Missing values.** A slice says what an absent value means: `no_match` (the engine's own reading), `match` or
  `unknown`. Negative operators on an absent value keep the engine's reading under `no_match`.
- **Stale data.** A slice with a freshness limit whose data is older than allowed (or has no data) is unknown: never
  included, and counted as excluded in a preview or a freeze, reported as unknown in a check.
- **Operators and values** are validated against the slice before anything is stored; a value the engine cannot read
  refuses the save.
- **Permission.** Saving, previewing and checking need `ManageCommercialScope` (default: general director and
  marketer). A slice that names its own permission is refused to a caller without it: `counterparty.creditLimit` needs
  `ReadCounterpartyCredit`, `counterparty.member` needs `ReadCounterparty`, `counterparty.partner` and `partner.member`
  need `ReadPartners`. Reading a saved scope (`applicabilityScope`, `checkApplicabilityScope`, freeze and unfreeze) applies the same
  rule: a caller who may not use every slice of the tree is refused (`SCOPE_SLICE_FORBIDDEN`), so criteria of a hidden
  slice are never shown. A rule evaluating a saved scope through `ScopeSavedEvaluationService` runs as the system
  (authorship was checked at save).
- **Counts only.** Whether a caller sees single records is decided per subject: `counterparty` needs
  `ReadCounterparty`, `partner` needs `ReadPartners`, `order` needs `ReadOrder`; products are catalogue data. Without
  the right a preview returns the count and no sample, and `checkScope` and `checkApplicabilityScope` are refused
  (`SCOPE_IDENTITY_FORBIDDEN`). Counterparty and partner counts then cover the whole base (not the caller's own
  clients): the marketer builds rules for everyone from attributes and learns no client.
- **Removed slices.** A slice deleted from the code gives `unknown` (reason `SCOPE_REASON_SLICE_REMOVED`) at evaluation
  and counts as unknown in a preview or a freeze; it never throws. Saving a tree with an unknown slice is still refused.
- **Units.** `counterparty.creditLimit` is whole currency units as stored in the column (unit `currency`); `order.total`
  is minor units (unit `minor`). The value in a criterion is compared as stored, with no scaling.

## Versions, dynamic and frozen

Every change of the tree or the mode bumps `version` and appends a `scope_history` row (`saved`, `frozen`,
`unfrozen`) with a snapshot, unique per scope, version and event. A save carries `expectedVersion`; a stale one is
refused (`SCOPE_VERSION_CONFLICT`). Saving the same tree again is a no-op: no new version, no history row.

Freezing stores the subjects that match at that moment in `scope_frozen_member` (one `INSERT ... SELECT`, at most
20 000 members, counted before and after the insert, more is refused and rolled back). The ids are also written into the
`frozen` history snapshot (`memberIds`), so a past decision on a frozen version stays reproducible after an unfreeze. A frozen scope answers from its membership and cannot be edited; the criteria are
still reported against current data for information. Unfreezing deletes the membership and the scope follows the data
again. Freezing a frozen scope and unfreezing a dynamic one are no-ops.

Save, freeze and unfreeze take one advisory lock per owner (`commercial-scope:<owner type>:<owner uuid>:<purpose>`) and
read under it, so a freeze never captures members of one tree under another (concurrent-writer test on real Postgres).
A save writes the tree in a fixed number of statements however large it is (statement-count test).

## Preview and check

`previewScope(subjectType, tree)` returns the capped count (`cap` 10 000, `totalCapped` when more), a sample of 20
subjects with the per-criterion result and reason of each, the data date (the oldest data behind the answer, now when
every slice is live) and the stale slices. `checkScope` and `checkApplicabilityScope` evaluate one subject and report
every criterion as `matched`, `not_matched` or `unknown` with a reason code the client translates
(`SCOPE_REASON_*`). The overall answer is three-valued: an unknown never turns into "applies", and a matching
exclusion ends the question.

All reads run with a statement timeout and bounded row counts; preview and freeze compile with the pessimistic reading
above, a check shows the three-valued one.

## Pickers

`scopeValueOptions(sliceKey, search)` lists attribute values (group, manager, territory, channel, price type, brand)
under `ManageCommercialScope` alone, so a rule author needs no right over those directories' screens. It names no
client or partner. `scopeValueLabels` returns nothing for counterparty and partner values without the identity right.

## For rules (what #481 part 2 needs)

`ScopeSavedEvaluationService.evaluate(ctx, scopeUuid, subjectIds)` evaluates a saved scope on up to 1 000 subjects in
one statement and returns, per subject, `matched | not_matched | unknown` with the reason of every criterion. It also
returns the scope version, the mode, the data date and the slice definition versions used, so a decision trace can pin
what it was computed with. Dynamic scopes are one query per call; callers evaluate an order's partner and lines in one
call. Ownership is by `ownerType` and `ownerUuid`: the rule creates its scope through `ScopeSaveService`.

## Owners

The owner decides whether its scope may still change (`ScopeOwnerLock`); an owner type nobody answers for is closed.

| Owner type | Editable while | Read by |
| --- | --- | --- |
| `rebate-program` | the program is a draft | the rebate program |
| `special-terms` (request uuid) | the request is the caller's draft; `counterparty` subject only | pricing (`DocumentScopePort`) |
| `marketing-activity` (activity uuid) | only as the activity is created | pricing (`DocumentScopePort`) |

## API (admin)

Queries: `scopeSlices(context)`, `scopeValueOptions`, `previewScope`, `checkScope`, `applicabilityScope(uuid | owner)`,
`checkApplicabilityScope`. Mutations: `saveApplicabilityScope`, `freezeApplicabilityScope`,
`unfreezeApplicabilityScope`. Errors carry stable codes (`SCOPE_EMPTY`, `SCOPE_FROZEN`, `SCOPE_VERSION_CONFLICT`,
`SCOPE_TOO_LARGE_TO_FREEZE`, ...); the portal translates them in ru and en when the builder lands.

## Known limits

- The slices read the live tables of the other plugins by fixed SQL; a column rename there needs the same change in
  `src/slices/` (the integration tests build those tables, so a mismatch is caught there only for the columns used).
- Product slices are exact ids (brand, category, product) and a name part; the typed-characteristic and
  property conditions of `shared/product-selection` are not slices yet.
- A counts-only caller can narrow filters until the count is one; counts alone are accepted by the owner.
- A condition for one specific client is not built by the marketer: a manager files it as special terms from the
  partner card (naming counterparties needs the caller's own visibility of them and `ReadCounterparty` or
  `ReadCustomer`).
