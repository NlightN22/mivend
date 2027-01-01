# Checks and policies framework

One way to add, run and act on any control: a limit, a stock or contract rule, an ERP-mandated
requirement, a customer rule, a manager's own limit. Orders are only the first **subject type**;
the framework is not tied to them. Introduced with #237; existing controls (#201, #205, credit,
reserve) are wrapped as providers gradually, when touched, not in one rewrite. The classified
inventory of every existing control is `docs/controls-inventory.md` (#241).

## Principles

1. **A check only describes a fact.** Pure: reads, never writes, blocks, sends or notifies. It
   returns findings, not a boolean.
2. **The consequence is a policy, separate from the check.** Policies live in the database and are
   edited by a permitted role in the manager portal, never an `if` in code. Each check has its own
   policy set: different checks have different consequences, recipients and stages.
3. **One stored result per subject, one read path.** Pages, list chips, health counters and detail
   views (e.g. #233) read the stored result. No check logic in a frontend.
4. **Fixed vocabulary.** New controls are new rows (a provider + default policy), not new mechanisms.

## Subject type

What is being checked: `order` today; later `customer`, `manager` (an actor's own limits), a
document, etc. A subject type declares: how to load the subject, its **stages**, who may see
findings, and its lock for recomputation. Checks belong to exactly one subject type.

Stages are defined per subject type. For `order`: `cart`, `checkout`, `pre-reserve`,
`pre-send-to-erp`, `on-edit`.

**`manager` (#242)** is an actor's own action being requested: the ref is not a stored entity but an
in-flight request the caller builds (`{ roleCode, branchId, params }`, `ManagerActionSubject`). The
subject type is **ephemeral**: it has no loader, lock or visibility, and its results are never stored
(there is nothing to open later, recompute or mark stale), so the caller evaluates it with
`ChecksService.evaluate` and acts on the strongest consequence instead of `runChecks`. Stages are the
action requested: `extend-credit-term`, `adjust-price`, `file-special-terms` (a manager files special commercial terms; `manager.special-terms-commitment-required`, default `warn`: a filing without a link to a contract commitment is accepted with a mandatory exception reason, a `block` policy row refuses it, #483), `activate-rebate-agreement` (a rebate agreement is filed or activated; `manager.signed-document-required`, default `block`: every covered contract needs its signed document, #484), `add-line` (staff add or quote of an article; `manager.line-without-customer-price` and `manager.line-without-organization`, default `block`, #463). Allowed consequences:
`info`, `warn`, `block`, plus `require-approval` at the two stages that have an approval executor.
`branchId` is the actor's branch, so a branch override applies to managers of that branch. The checks
are registered by the plugins that own the rule (rule text: `docs/access-control.md`, layer 5).

## Check (provider)

- Registered in the `CheckRegistry` (see Implementation); `code` is a stable dotted key
  (`erp.contract-with-storage-org`, `erp.organization-stock`, `credit.limit`) and is never reused.
- Declares `subjectType`, `stages`, a one-line `description` (the list in the manager UI is
  generated from the registry, not maintained by hand).
- `evaluate(subject, ctx)` returns findings: `severity` (`info`/`warning`/`error`), optional
  `lineRef`, structured `facts` (needed/available/organization ids...), a message key. Text is
  built from `facts` at render time; prose is not stored.
- Data it cannot judge yields no finding, never a false positive.

## Policy (business rule)

One row per (`check code`, `stage`, scope): consequence, recipient, enabled flag, history (who changed
what, when). The scope is global (`branchId` null) or one branch: a branch row overrides the global row of
the same (check, stage) for subjects of that branch, a branch without a row follows the global one.
Editable in the manager portal ("Controls and policies" tab, own permission; a scope selector edits the
global default or a branch override, "Reset to global" drops an override). The portal's former per-branch
control toggles are rows of this table (#241).

| Consequence        | Effect                                                                       |
| ------------------ | ---------------------------------------------------------------------------- |
| `info`             | recorded and shown, nothing else                                             |
| `warn`             | shown to the recipient, the subject proceeds                                 |
| `hold`             | the subject is not advanced until the cause is fixed; no manual action, confirmation or approval waives a hold of an order (#437) |
| `block`            | the transition is refused with the reason                                    |
| `require-approval` | creates a requirement for a role; the chain is the approvals service's job   |

Which consequences make sense is limited by the subject type (a customer cannot be "reserved").
Recipient is a role/scope via `access-control`; escalation (manager -> head) is
`require-approval`, not a new mechanism. Default for a new check is `warn`; tightening is a data
change. End customers see at most a soft, generic note, never internals.

## Orchestrator and stored result

- One entry point `runChecks(subjectType, subjectRef, stage)`; flows (`reserveOrder()`, listeners,
  resolvers) call it and act on the returned consequences instead of repeating rules.
- `check_result`: subject type + id, `check code`, line ref, severity, `facts`, data version,
  `computedAt`. An event of relevant data only marks the subject stale; recomputation runs under
  the subject's lock (`docs/concurrency.md`). A staff override is recorded in the subject's
  history: who, when, which findings.

## Adding a check

Use the `checks-policy` skill. Rule text of a concrete check lives in its domain doc (for ERP order
requirements: `docs/order-contracts.md`) with a reference to the `code`; this file holds only
the framework.

## Implementation (`packages/plugins/checks`, `@mivend/plugin-checks`)

Subject-agnostic: it depends only on `shared` and `access-control` (permissions); subject types
and checks are registered by the plugins that own them (the one exception is the domain-free `manager` type).

- **Registration.** A plugin imports `ChecksPlugin`, injects `CheckRegistry` and calls
  `registerSubjectType({ type, stages, allowedConsequences, loadSubject, lockKey, dataVersion? })` and
  `registerCheck({ code, subjectType, stages, description, defaultConsequence?, evaluate })` from
  `onModuleInit`. Plugin init order is not assumed: stage names and the default consequence are
  validated whenever both sides are known; duplicate codes/types throw at startup.
- **Policies.** `check_policy` is unique on (`checkCode`, `stage`) among global rows and on (`checkCode`,
  `stage`, `branchId`) among branch rows (two partial indexes). A global row is created lazily on first run
  (or first list) from the provider's default: `stageDefaults[stage]`, else `defaultConsequence`, else `warn`;
  `defaultEnabled` (a boolean, or a record by stage where a missing stage is on) lets an opt-in control start
  off. A branch row exists only when an editor saves one (it starts as a copy of the global row).
  `SubjectTypeDefinition.branchId(subject)` names the subject's branch; a run takes the branch row over the
  global one. `stageConsequences` allows an extra consequence at one stage only (the `order` subject allows
  `block` at `cart` only, for input validation); the provider defaults are validated against it.
  `CheckPolicyService.resolve(ctx, code, stage, branchId)` is the read-only lookup for a consumer that is not a
  run (an order interceptor, a placement decision): branch row, else global row, else the declared default.
  Global rows are created lazily by a run or by listing the policies (the manager tab), never by `resolve`, so
  a consumer that resolves before either has run reads the declared default; the resolved value is the same
  either way because a lazily created row starts from that default. A stage's consequence can be consumed by
  a flow other than `isHeld`: `credit.limit` at `checkout` is read by the placement decision (hold = the over-limit
  order waits for a manager, warn/info = it goes on after the customer's acknowledgement), so its `hold` default is
  live, not decorative. That `hold` is NOT the staff-confirmation hold of `pre-reserve` / `pre-send-to-erp`: it
  routes the placement (the order is placed and waits for a manager) and the tab shows a caption saying so. The
  check therefore has no `pre-reserve` / `pre-send-to-erp` stage; adding one would hold the same order a second
  time. A change or reset of this policy applies to orders placed afterwards: already placed orders keep the route
  they were placed with and are not recomputed. `enabled=false`
  skips the provider and clears its stored findings. `updateCheckPolicy` rejects a consequence the
  subject type does not allow at that stage and appends `check_policy_history` (before/after, user id);
  `resetCheckPolicyOverride` removes a branch row (recorded in the history as removed).
- **Schedule (#548 B2).** A row carries two nullable days, `warnFrom` and `blockFrom` (process zone, `localIsoDay`). Before
  `warnFrom` the provider is skipped as for a disabled row; from `warnFrom` until `blockFrom` the consequence is capped at
  `warn` (`info` stays `info`); from `blockFrom` the configured consequence applies. A missing `warnFrom` means the warning
  phase has begun, a missing `blockFrom` means in force from `warnFrom`, both missing is today's behaviour. A date never
  turns a disabled row on. `CheckRegistry.effectivePolicy` applies the schedule and then the hard floor, and is the only
  reader: `runChecks`, `resolve` and the list use it, so no reader sees another rule. `setCheckSchedule` (`ManageCheckPolicies`)
  sets the dates of one stage or of every stage of a check, validating all stages before the first write; it is refused with
  a named code for a hard control at a gating stage (`CHECK_SCHEDULE_HARD_CONTROL`), for a stage that does not allow `warn`
  (`CHECK_SCHEDULE_WARN_NOT_ALLOWED`) and for a block date before the warning date (`CHECK_SCHEDULE_DATES_REVERSED`), and is
  recorded in the history. The list shows the configured consequence and a `scheduleState` (`none`, `notStarted`,
  `warnOnly`, `inForce`); `checkDefinitions.scheduleRefusals` names the stages where the editor shows the reason instead of
  the date fields. A date passing is not an event: stored results refresh on the next run of the stage, like any other
  time-driven state.
- **Placement stage and explicit input (#349).** The `order` stage `placement` is evaluated only by the placement decision,
  never by `runChecks`. `ChecksService.evaluateWithInput(ctx, type, subject, stage, input)` is the pure path (no lock, nothing stored)
  for a decision that needs facts the stored subject lacks (the payment form is known only at `addPaymentToOrder`); providers read
  them as `CheckContext.input`, and a branch row overrides the global one through the subject's `branchId`. The eight
  `payment.confirmation.*` checks and the two `payment.credit.*` checks (`limit-exceeded`, `overdue`; rule text: `docs/payments.md`
  "Confirmation matrix") use it: `hold` routes the order to manager confirmation, `warn`/`info`/disabled lets it go on (a softened
  credit row then falls through to the order's confirmation matrix case). The order subject needs no new consequence for it. A failure of the check
  itself never stops the order (#415): it is logged, recorded in `order_check_failure` at stage `placement`, and the order waits for a manager.
- **Run.** `ChecksService.runChecks(ctx, subjectType, subjectRef, stage)` takes the subject's
  advisory lock (`lockKey`), loads the subject under it, evaluates providers of the stage, replaces
  that subject+stage rows of `check_result` and returns `{ findings, strongestConsequence }`.
  Strength order: `info < warn < require-approval < hold < block`.
- **Ephemeral subjects.** `SubjectTypeDefinition.ephemeral` makes `loadSubject`, `lockKey` and
  `visibleSubjectIds` optional (the registry requires the first two otherwise).
  `ChecksService.evaluate(ctx, type, subject, stage)` is the pure path: it resolves policies (branch row over
  global, global rows created lazily like a run), runs the enabled providers on the caller's subject and returns
  the same `{ findings, strongestConsequence }`, with no lock and no `check_result` write. `runChecks` and
  `markStale` refuse an ephemeral type, `evaluate` refuses a stored one. The caller's own read-compute-write
  (for example a price adjustment) takes its own lock per `docs/concurrency.md`; a policy edited between
  evaluate and act applies to the next request. Providers get the policy `recipient` in `CheckContext`, so a
  control can name the role whose limit applies as data (the credit-term check) instead of a role code in code.
  The `manager` subject is registered by `ChecksPlugin` itself (`ManagerSubjectRegistrar`): its three
  consumers do not depend on each other and it carries no domain data.
- **`require-approval` bridge.** The flow, not the framework, turns the consequence into an approval request
  (an external approval request of its own kind); the approvals service owns the chain. No finding or a `warn`/`info` consequence takes the ordinary path.
- **Provider errors are never swallowed by the framework.** A throwing provider is logged at error
  level and the run rethrows; the transaction rolls back, so the previous stored results stay and a
  broken check never reads as "no findings".
- **Order flows fail closed (#437).** `OrderChecksService.isHeld` (reserve) and `OrderSendHoldService` (send) catch
  the rethrown error and hold the order, so a failing check never lets an order through. The failure is also
  logged at error level and written to `order_check_failure` (text cut to 500 characters, kept 30 days, pruned by a
  scheduled task) on its own connection, deferred and not awaited; the queue is bounded (100 pending writes,
  extra ones are dropped and counted in the error log) and `orderCheckHealth` lists it as `check-run-failed` per
  stage for 7 days. In `reserveOrder` the checks run inside a savepoint, so a SQL error in a provider cannot
  abort the reserve's transaction. A manual or external-approval reserve of a held order is refused with the reason; the approvals sweep that retries it logs the refusal on every pass while the hold stays, and the held finding stays on the order card.
- **Send-only checks.** A provider with `sendOnly: true` holds only the ERP send: `isHeld` (the reserve gate) ignores
  its hold. The external approval checks (`docs/external-approvals.md`) are send-only.
- **Hard controls.** A provider with `hard: true` cannot be disabled or weakened below `hold` by a policy row at
  `pre-reserve` and `pre-send-to-erp` (an update is rejected, a stored weaker row is raised at run time and in the policy list). The
  order data controls are hard (export data, seller organization, contract, freight trading point); the organization
  stock and the organization contract controls stay `warn` by policy until the register data is verified against the ERP.
- **Stale.** `markStale(ctx, subjectType, subjectId)` (under the same lock) flags stored rows; a
  subject with no stored findings has nothing to flag, callers needing freshness re-run. Data
  handlers (stock-organization, storage-location, contract) do not mark in their own transaction:
  they write a durable, idempotent row to `check_stale_request` (kind + key, a version counter bumped
  by a repeated request) in the same transaction as the data change, so a retried message cannot
  lose the request and no order lock is held across a bulk load. `CheckStaleRequestService.drain`
  (fast path right after commit, plus the `check-stale-requests` scheduled task every minute)
  marks the affected subjects stale in short per-subject transactions (keyset pages, no cap) and
  deletes a request only if its version is unchanged. One pass visits every row by keyset, so rows without a
  handler in this process or failing ones never starve later rows; they stay for the next pass. A transaction-level
  advisory try-lock per request keeps two processes (scheduled task and post-commit drain) from duplicating work
  without blocking the writer's upsert. A request for a subject type this process does not know is kept. A tombstone or delete that carries an entity id shared by several rows removes
  all of them and marks every affected product.
- **A policy takes effect for new runs; stored results are flagged out of date.**
  `updateCheckPolicy` (consequence or `enabled` changed) writes a `check-code` stale request in the
  same transaction (never a mass UPDATE under the policy lock, which could deadlock with a run
  holding result rows) and publishes `CheckPolicyChangedEvent`; the drain flags the results. Runs share-lock the
  policy rows, so a run in flight cannot leave fresh-looking results of the old policy. A disabled
  check keeps its old findings, flagged stale, until the subject is next recomputed. Loosening a
  `hold` at `pre-send-to-erp` re-drives the held sends (see below); a policy loosened from `hold` at
  `pre-reserve` does NOT auto-advance the order: it stays in the confirmation queue until staff confirms.
- **A send hold is rebuildable.** A hold at `pre-send-to-erp` leaves a `skipped` outbox row with a
  fixed reason. A staff confirmation of an already reserved order (stamps the reservations,
  `OrderStaffConfirmedEvent`) or a policy that stops holding re-drives those rows through the
  normal rebuild (`HeldSendRedriveService`), so a hold cannot block the ERP send for good. The
  row stays `skipped` while another policy still holds the order. The event path is only the fast
  path: a scheduled sweep (`erp-integration-held-send-redrive`, every 5 minutes) re-evaluates every
  held row (and rows whose rebuild failed, retried with a growing delay and given up after 7 days, after which
  they stay counted as skipped in outbox health) through the same rebuild, so a missed event, a failed
  rebuild, or a hold cause that disappeared with new data (for example a stock-organization row
  arriving) still ends in a send. Rebuild takes the outbox row lock first, then the order lock
  after the build, the same lock the live enqueue holds across check + insert, so a confirm and a
  re-drive in parallel produce exactly one outbox row.
- **Locking trade-off.** An order run takes `reserve-order:<id>`, the same lock as the reserve, so
  a long recompute delays the reserve of that order. The lock is taken once, inside `runChecks`,
  and held to the end of the surrounding transaction, which also covers the cross-stage cleanup.
- **No unique constraint on `check_result`.** A provider may emit several findings for one
  (check, line), and `lineRef`/`stage` are nullable, so a correct key does not exist at framework
  level; the guarantee is delete-then-insert under the subject lock, proved by concurrent-run tests.
- **Visibility.** A subject type must declare `visibleSubjectIds(ctx, ids)`; `findResults` (and so the Admin
  `checkResults`) returns nothing for a subject outside it, and nothing for an unknown subject type or one
  without a rule (fail closed), so stored findings never cross the actor's scope.
  The `order` subject type is registered by `plugin-reservation` (loader, lock `reserve-order:<id>`,
  stages, `info|warn|hold`); its ERP providers by `plugin-erp-integration`. Order callers use
  `OrderChecksService.run`, the only caller of `runChecks` for orders.
- **Checks live with the plugin that owns the rule.** A plugin registers its check from `onModuleInit`
  (it needs only `ChecksPlugin` and the subject type string; the data it reads comes from its own services or the
  subject). `plugin-moq` owns `order.multiplicity`, `plugin-deferred-payment` `credit.limit`,
  `plugin-acquiring` `order.line-without-organization` and `order.contract-unresolved`,
  `plugin-freight-shipping` `delivery.freight-trading-point`, `plugin-reservation` `erp.export-data-missing`,
  `plugin-erp-integration` the ERP-mandated contract and stock checks. Rule text: `docs/order-contracts.md`.
- **Admin API.** `checkResults(subjectType, subjectId)` and `checkDefinitions(subjectType?)` need
  `ReadCheckResults` (granted to every role that reads orders, see `docs/access-control.md`); `checkPolicies(subjectType?)` and `updateCheckPolicy(input)` need
  `ManageCheckPolicies`.

### Policy editing rights for the `manager` subject (#242)

`updateCheckPolicy` and `resetCheckPolicyOverride` need `ManageCheckPolicies` for every subject type, `manager` included; no dedicated permission is added. Softening a manager limit (block to warn) is therefore a general-director / portal-admin decision, the same audience that already softens order controls; `docs/access-control.md` records this. A branch override saved without a recipient inherits the global row's recipient, so a branch never loses the credit-term limit role by omission.


### Template rules on special terms and marketing activities (#482)

A violation of the published mechanism template (kind, allowed roles, required/hidden/locked fields, ranges, required
scope) is deliberately **not** a check and has no policy row: it is a validation error of the filing itself (a refused write,
`documentTemplate.INVALID <CODE:field>` / `CHOICE_REQUIRED` / `UNAVAILABLE`), decided from the document's own input and
the template, with no stored subject, no stage and no consequence to vary. The template is the owner-changeable policy:
publishing, retiring or editing it changes what is allowed with no code change. Without a published template of the
kind the filing is unchanged. The `controlLevel` and `compatibility` of a template are still not applied to these
documents (`docs/special-terms-and-marketing.md` "Templates").

### Price stacking and its cap (#482)

Price stacking and its total cap are deliberately **not** a check and have no policy row here: they change how the price
is calculated and raise no finding. The owner-changeable control is the published compatibility policy (off by default,
`docs/pricing.md` "Commercial policies"). The price floor keeps applying to the resulting line price through
`order.below-floor-price`.

### Special terms caps (#537)

`manager.special-terms-cap-exceeded` (subject `manager`, stage `file-special-terms`, default consequence block) reports a special
terms benefit above the cap of its commitment level, or a period longer than the maximum. The numbers are rows of
`special_terms_limit` (`docs/special-terms-and-marketing.md` "Hard caps and commitment level"), not code; the consequence is the
policy row of the check. The check evaluates only the special terms path; marketing filings never run it.

### Partner block (#496)

`partner.blocked` (subject `order`, stage `cart`, default consequence `block`) reports an active block of the buyer's partner. Like
the multiplicity cart rule, the consequence is read from the policy row by the order guards (cart interceptor and the placement and
payment transitions of the shop API); rule text: `docs/partner-risk.md`.
