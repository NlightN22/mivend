# Partner credit change: design note (#471, phase 1)

Status: implemented (phase 2); the owner approved every recommended default of the open questions. The kind is published in Work contract 6.18.0 and the body follows it (`creditLimit`, `termDays`, `counterparties[]`, no credit quality, no participants). Deviation: the sender is a sibling of the contract one, not a shared core. Basis: `adr-008-credit.md` ("changes only through approval"), `docs/contract-ownership.md`
("Credit limit change through the approvals service"), `docs/external-approvals.md` ("Contract credit limit change approvals"),
the `approvals` and `approval-no-self-approval` skills, `docs/concurrency.md`, `docs/access-control.md`.

## 1. How the counterparty-level flow works today (facts)

| Part | Where | What it does |
| --- | --- | --- |
| Request record | `plugins/partners/src/entities/contract-limit-change-request.entity.ts` | `uuid` is the approval `documentId`; `number` from `NumberingService` type `contract-limit-change`; `version`; `status` `submitted/approved/rejected/returned/cancelled/stale`; `payload` jsonb (currency, justification, lines, stale reason); `initiatorErpId`; `approvalId`; `statusReason`; `decidedAt`. |
| One open request | `contract-limit-change-target.entity.ts` | One row per contract; unique partial index on `contractId WHERE open` allows a single open request per contract. |
| Filing | `limit-change/contract-limit-change.service.ts` | Justification 40..4000 chars, initiator needs an ERP id, counterparty write scope; under lock `contract-limit-change:<counterpartyId>` in one transaction: plan, refuse on cap violations, refuse on an open request, save request + targets, `port.enqueue` (outbox row in the same transaction). |
| Plan and caps | `contract-limit-plan.ts`, `contract-limit-caps.ts` | Pure functions. `poolOf` = sum of active, not individually controlled contract limits (minor units). `partnerViolations`: `PARTNER_AMOUNT_EXCEEDED` only when the pool grows and others plus new pool exceed the partner amount; `PARTNER_TERM_EXCEEDED` only when counterparty days grow above both partner term and old days; null partner figure is no cap. Partner-level breaches are worded neutrally (the partner figures are raised first by their own request). |
| Port | `limit-change/contract-limit-request.port.ts` | The partners plugin never imports the approvals plugin; the approvals plugin registers `enqueue` on a central instance (a branch answers "not connected"). |
| Outbox and sender | `external-approvals/src/contract-limit/` (`contract-limit-request.service.ts`, `-body.ts`, `-request-sender.service.ts`), entity `external_contract_limit_approval_request` | Unique `(documentUuid, documentVersion)`, `orIgnore` insert (repeat filing is a no-op), stable `idempotencyKey`, scheduled task `external-approvals-contract-limit-sender` claims, sends with no lock held, records, retries with backoff. |
| Body | `contract-limit-body.ts`, `request-contract/approval-request.schema.json`, `request-cross-rules.ts` | `approvalType` `contract.credit-change` (Work contract 6.4.0, pinned in the schema header), `contractCreditChange.limitChanges[]` with `level` enum `counterparty \| contract` only; cross rules demand exactly one counterparty line, at least one contract line, at least one real change. `creditQuality` comes from `CreditQualityService`. Mivend sends no approver list; only `initiator` and `participants.manager` (counterparty manager). |
| Result | `contract-limit-result.handler.ts` | Finds the outbox row by `approvalId` or idempotency key (`causationId`), takes the request lock, ignores a result for another version or an already completed row, stores the result row keyed by event id (redelivery safe), calls `ContractLimitApplyService.applyDecision`. A not-required answer (decrease, transfer) completes the request as approved at once. |
| Apply | `limit-change/contract-limit-apply.service.ts`, `contract-limit-stale-check.ts` | Locks in order: `contract-limit-request:<id>`, then `contract-limit-partner:<partnerId>` (else a per-counterparty lock), then `contract:<id>` per line. Re-reads state under the lock, compares each changed figure with the request baseline (`BASELINE_CHANGED`), re-judges caps (`CAP_EXCEEDED`), `CONTRACT_MISSING`; any of them makes the request `stale` and writes nothing. Otherwise writes the figures, bumps the contract version, appends a `limit-change` amendment, publishes `ContractVersionedEvent`. |
| API | `limit-change/contract-limit-change.resolver.ts`, `api/contract-limit-change.schema.ts` | `contractLimitChangePreview`, `requestContractLimitChange` (need `ManageContracts` and `ReadCounterpartyCredit` plus counterparty write scope), `contractLimitChangeRequests` (amounts masked to null without `ReadCounterpartyCredit`). |
| UI | `packages/manager/src/components/contracts/limit/*`, `composables/useLimitChangeForm.ts`, `useContractLimitRequests.ts`, `api/contractLimitChange.ts` | Modal with debounced preview, violations list, stale reason, requests panel on the contract card. |

Partner side today: `Partner.creditLimitAmount` (numeric 18,2, null) and `creditTermDays` (int, null) have no edit API; the only
writer is `PartnerCreditInitService.write` (once, empty partners only, one `credit-init` row in `partner_structure_log`). The
resolver `partner-credit.resolver.ts` gates both fields by `ReadCounterpartyCredit`. `PartnerCredit.vue` shows them and three
disabled buttons (`changeLimit`, `changeTerm`, `createApproval`) with the hint "in development".

Observations that shape the design:

- The approvals schema and the Work contract know no partner level; `docs/contract-ownership.md` says the partner line "cannot be sent yet".
- A partner has no ERP id (a mivend entity: `uuid` and a numeric `number`); the exchange refers to it by `uuid` (`docs/identifiers.md`).
- Partner structure operations lock `partner-unlink:<id>` / `partner-link:<counterpartyId>`; the contract apply locks
  `contract-limit-partner:<id>` and does not take `partner-unlink`. A merge or move can therefore race the cap judgment. Existing gap,
  not widened here; the partner apply below re-reads membership under its own lock and marks a retired partner stale.

## 2. Proposed partner-level flow

Principle: same shape as the contract flow, a separate request kind, no change to the contract flow.

1. **Request entity** `partner_credit_change_request` in the partners plugin: `uuid` (= approval `documentId`), `number` (new numbering
   type `partner-credit-change`, own database sequence, digits only), `version`, `status` (same set as the contract request), `partnerId`,
   `payload` jsonb `{currency, justification, partnerName, partnerNumber, currentAmount, requestedAmount, currentTermDays, requestedTermDays, stale?}`,
   `initiatorErpId`, `approvalId`, `statusReason`, `decidedAt`. Open-request guard: partial unique index on `partnerId WHERE status = 'submitted'`
   (no target table is needed, the aggregate is one partner). Migration: one table, one sequence.
2. **Kind with the approvals service** `partner.credit-change` (recommended; see open question 1): body `partnerCreditChange {partner {id: partner uuid,
   number, name}, currentLimit, requestedLimit, currentTermDays, requestedTermDays, counterparties[] (name, erp id, pool, main-contract days),
   creditQuality (aggregate over the partner's open counterparties), justification}`. Mivend sends no approver, no threshold; `initiator` is the filing
   staff member. Self-approval and not-required routing stay the service's (`approval-no-self-approval`): the result event is authoritative and may arrive
   before the HTTP answer is recorded; the sender and handler are idempotent exactly like the contract ones.
3. **Port and outbox**: `PartnerCreditRequestPort` (partners plugin) registered by the approvals plugin on central; outbox entity
   `external_partner_credit_approval_request` (unique `(documentUuid, documentVersion)`), sender task and result handler. To limit duplication the claim/record/retry
   core of `ContractLimitRequestSenderService` is extracted into a small shared helper used by both senders; the result handler is a sibling of
   `ContractLimitResultHandler` and `ApprovalResultService` tries it next to the others.
4. **Filing** (`PartnerCreditChangeService.request`): needs `EditPartners` + `ReadCounterpartyCredit` and the partner scope; justification 40..4000; initiator ERP id;
   under lock `contract-limit-partner:<partnerId>` in one transaction: re-read the partner and the pools, validate (below), refuse when a request is open,
   save the row, `port.enqueue`. `preview` runs the same validation with no write.
5. **Validation** (pure function in `partner-credit-caps.ts`, reusing `poolOf`, `parseLimitMinor`):
   - amount: decimal, at most 2 digits, `>= 0`, within numeric(18,2); term: integer days `0..36500` (the contract limits' bounds);
   - at least one figure changes; a figure may go from empty to a value, not back to empty (open question 3);
   - `PARTNER_AMOUNT_BELOW_POOLS`: a new amount lower than the sum of the counterparties' pools (partner >= counterparty), reported by the shortfall;
   - `PARTNER_TERM_BELOW_COUNTERPARTY`: a new term lower than the largest counterparty main-contract term. Judged only when the request lowers the term, so the
     known 180-day clamp case (partner term below counterparty terms) does not block a request that keeps or raises it, mirroring `PARTNER_TERM_EXCEEDED`;
   - raising the partner figures never violates a cap (the counterparty level is below);
   - v1 never edits counterparty or contract limits in the same request: to go below pools the counterparties are lowered first (open question 4). Superseded by #495: the request may carry contract lines, see `adr-008-credit.md` "Three-level request".
6. **Apply** (`PartnerCreditApplyService.applyDecision`, from the result handler): lock `partner-credit-request:<id>`, then `contract-limit-partner:<partnerId>`
   (the same lock the contract apply uses, so pools and the partner figure are judged against one consistent state), then `SELECT ... FOR UPDATE` on the partner row. Under
   the locks: partner retired or inactive gives `stale` (`PARTNER_RETIRED`); stored figures differ from the request baseline gives `stale` (`BASELINE_CHANGED`, for
   example a credit-init write in between); caps re-judged on pools read now gives `stale` (`CAP_EXCEEDED`); else write both figures with the partner `version` untouched
   (the entity has none; the row lock is the guard), append the log row, close the request. Stale never writes. The lock order (request, partner) matches the contract path, and
   no path takes them the other way round.
7. **Audit**: add operation `credit-change` to `STRUCTURE_OPERATIONS` and to the check constraint `CHK_partner_structure_log_operation` (migration); one
   `partner_structure_log` row per applied change in the apply transaction (`PartnerStructureLogService.record`), reason `Approved partner credit change <number>`, `partnerIds [id]`,
   `counterpartyIds []`. Before/after values stay in the request payload (the log has no value columns; adding them is not needed). The `Partner` entity is already journaled by the change journal, so the
   figure change also appears there.
8. **GraphQL** (partners schema): `partnerCreditChangePreview(input)`, `requestPartnerCreditChange(input)`, `partnerCreditChangeRequests(partnerId)`; amounts masked to null without
   `ReadCounterpartyCredit`, like the contract list. Codegen runs by me in phase 2.
9. **Permissions**: no new right (recommended): `EditPartners` + `ReadCounterpartyCredit` + partner scope (own / department / all), mirroring "ManageContracts + ReadCounterpartyCredit + write scope". Matrix test in `access/partner/`. A new right would need a release grant entry (`default-role-release-grants.ts`).
10. **Manager UI** (`PartnerCredit.vue`): `changeLimit` and `changeTerm` open one modal with both figures (the clicked one focused), prefilled with the current values, debounced preview with
    violations, justification, submit; `createApproval` opens the same modal (open question 7). Buttons are disabled with a hint only when the user lacks the rights, or an open request exists
    (shows its number). A requests panel on the Finance tab lists number, status, figures, stale reason. Reused: `useLimitChangeForm` logic, `LimitViolations.vue`, `LimitStaleReason.vue`, `limitStaleReason.ts`.
    All text in ru and en (vue-i18n, `partners.*`), colors only through ui-kit tokens, screenshots in both languages and both color modes.

## 3. Reuse estimate

Reused as is: numbering service, `withAggregateLock`, port pattern, outbox/idempotency pattern, claim/retry core (extracted), `ApprovalsClient`, result-event parsing, result store keyed by event id, `PartnerStructureLogService`,
`poolOf`/`parseLimitMinor`, stale-reason UI components, preview/violations UI logic. Roughly 60 percent of the structure is copy-by-pattern; new code is the entity and migration, partner caps function, service, apply, resolver and schema,
body builder, request schema additions, the modal and the requests panel. The approvals JSON schema and its cross rules change only with the Work contract (question 1).

## 4. Tests (test-design levels, none run in phase 1)

- Unit: partner caps (amount below pools, term below counterparty, lowering only, empty figure, 180 clamp case, minor units); plan validation (bounds, no-op change, decimal digits); body builder against the pinned request schema (contract test, golden body); stale check.
- Integration on real Postgres (`make test-int`, run by the lead after the audit): filing atomicity (request row and outbox row commit together, nothing on a refused filing), repeat `enqueue` gives one outbox row, one open request per partner (concurrent filers: one wins), apply
  writes figures and one log row, redelivered event applies once, stale version ignored, concurrent-writer tests: apply vs credit-init, apply vs a contract-limit apply on a counterparty of the partner, apply vs partner merge (retired gives stale), two requests resolved at once. Not-required answer completes the request as approved.
- Access (`make test-access`): role x entity matrix for the three operations, masked amounts without `ReadCounterpartyCredit`, a partner out of scope answers like a missing one.
- Manager unit tests: modal state, buttons enabled and disabled states, both languages. E2E: one scenario in the partner group at most, with the approvals client mocked on the server side, run by the lead.
- Not covered by design: a real approvals service (tests mock the client, `AGENTS.md`).

## 5. Open questions (owner or approvals service team)

1. **Kind with the approvals service.** New kind `partner.credit-change` (recommended default, the body above) or a `partner` level added to `contract.credit-change`. Needs the Work contract before the sender can be shipped; until then a request of an unknown kind returns to its author with the service's error (documented behavior), so phase 2 can ship wired.
2. **Who approves and thresholds.** Recommended default: the service decides (decrease and no-grow answered not-required, a raise by the initiator's direct manager with the larger-of rule on the resulting figures, the general director above a ceiling; initiator equal to approver is skipped). Does the partner have a "client manager" to send as `participants.manager`? Default: the partner's responsible employee ERP id when it exists, otherwise omitted.
3. **May a figure be cleared** (back to "no cap")? Default no: the figures are mandatory and explicit once set (ADR-008); empty to value is allowed.
4. **Lowering the partner below the sum of pools.** Default: refuse in v1 with the shortfall; a combined request that also lowers counterparty and contract limits is a later extension.
5. **Setting a first figure on a prepayment partner** (both figures empty after credit init). Default: allowed through the same request; the "current" figure is sent as 0 and a null flag is not sent (the approvals contract requires numbers). Does the owner want that, or only partners with figures?
6. **Rights.** Default `EditPartners` + `ReadCounterpartyCredit` with the partner scope, no new right. Should heads only (not managers) file partner-level changes?
7. **The third button `createApproval`.** Default: same modal and flow as the two others. If the owner means something else (a free-form approval about the partner), it stays disabled and is a separate issue.
8. **Currency.** Default: channel default currency, as the contract flow; the sum of pools ignores contract currencies today. Confirm that partner figures are single-currency.
9. **Ceilings.** Is there an absolute upper bound on the amount or term a request may carry (the term clamp of 180 days at init suggests placeholders above it)? Default: only the numeric and 36500-day format bounds in mivend, business ceilings stay in the service.
