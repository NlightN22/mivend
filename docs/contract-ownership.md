# Contract ownership, term and status (#469, slice 1)

Same model as the counterparty (`counterparty-ownership.md`): a fixed authority per field, never last-write-wins. The
single source is `CONTRACT_FIELD_OWNERS` (`packages/plugins/counterparty/src/contract-ownership.ts`); a new `Contract`
column does not compile until it is listed, and a unit test pins the portal-owned set.

| Owner | Fields |
| --- | --- |
| Portal | name, organization, currency, price type, contract kind, payment kind, payment delay days, brand manufacturer, active flag, contract date, `validFrom`, `validTo`, settlement mode (`by-orders` / `by-contract`) |
| ERP | credit limit, debt days limit, controlled-individually, effective credit limit, customer-contract flag |
| Local | `erpId`, `uuid`, `number`, `version`, counterparty, contract type, search key |

- Identity: immutable `uuid` (backfilled by migration 1791703600000), numeric `number` (instance code + 7 digits from
  `mivend_number_seq_contract`, also given to contracts first created by the stream), `erpId` empty until the ERP answers
  (the card flag `awaitingErp`; such a contract is never offered for an order and is hidden from the customer).
- `version` counts committed portal changes (0 = never edited in mivend, a created contract starts at 1). Only
  `ContractEditService` moves it, under the `contract:<id>` aggregate lock; the stream takes the same lock.
- Numbers: contracts that existed at migration time got the bare 7-digit sequence value (SQL cannot know the instance
  code); new contracts get the instance code plus 7 digits like every other document.
- Credit fields (`creditLimit`, `effectiveCreditLimit`, `debtDaysLimit`, `controlledIndividually`) are returned as null
  to a caller without `ReadCounterpartyCredit`, on reads and on create/update results.
- `priceTypeId` on create and on change must be a type the actor may use (`PriceTypeAccessService.isExternalIdAllowed`,
  the rule discount grants use); otherwise `ForbiddenError`.
- Status uses the local business day (process `TZ`), not the UTC date.
- `contract_erp` mirrors the last ERP-sent state and is written only by `ContractService.upsertActiveState`.
- Stream rule: a contract with `version = 0` is overwritten as before; once edited (`version > 0`) the stream keeps the
  portal-owned fields and still writes the ERP-owned ones. An ERP tombstone still deactivates the contract even when it was edited in mivend: the ERP deletion is authoritative. The same holds for an ERP `isActive = false` on an edited contract; an ERP `isActive = true` never re-activates it.
- Matching an inbound event to a contract created in mivend by the echoed uuid is a named seam in
  `ContractService.upsertActiveState` (`MATCH-BY-UUID SEAM`); the echo field is not in the event contract yet.
- Term: `validFrom` and `validTo` are mandatory on create and whenever an update touches them (service validation); the columns stay nullable
  for ERP-imported contracts, whose status is `unknown-term`. The maximum term is the global setting
  `contractMaxTermMonths` (default 12) and the "expiring" threshold `contractExpiringDays` (default 30); both are edited
  in the global settings and read by `ContractSettingsService`.
- Status is computed by `contractStatus` (never stored): `terminated` (inactive), `unknown-term`, `upcoming`, `expired`,
  `expiring` (within N days of `validTo`, ends inclusive), else `active`. Exposed as `Contract.status`.
- Immutable once movements exist: counterparty, organization, settlement mode, currency, contract kind. The movement
  signal is `ContractMovementsPort` (one SQL): a settlement entry or balance, or a proforma invoice of the contract's local id,
  or, once the contract has an ERP id, an order that selected it or an ERP sales document of it.
- Organization, price type and currency are checked against existing entities (`ContractReferenceService`) on create and
  when changed; an unknown value is a user input error. The brand-dedicated contract type
  (`MANUFACTURER_REQUIRED_CONTRACT_TYPES`) must name a manufacturer on create.
- On update the term is validated only when the edit touches `validFrom` or `validTo`; an unrelated edit is never blocked by a
  missing term or a lowered maximum.
- Admin API: `contracts(counterpartyId)` (bounded per counterparty, no filters), `contract(id)` need `ReadCounterparty`
  and a visible counterparty; `createContract`, `updateContract` need `ManageContracts` plus write scope on the
  counterparty. Credit fields are never touched. Changes are journaled by the change journal (`Contract`, `ContractErp`).
- Not in this slice: outbound events, commitments, UI. Amendments, renewal and the bulk renewal are slice 2 below.

## Amendments, renewal and bulk renewal (#469 slice 2)

- **Amendment** (`contract_amendment`): append-only record of a change of terms after creation. Own `uuid`, numeric `number`
  (sequence `mivend_number_seq_contract_amendment`, document type `contract-amendment`), contract, `effectiveFrom`, `type`
  (`extension | terms-change | limit-change | other`, a mivend-internal vocabulary kept as a constant, not an ERP enum),
  `beforeValues` / `afterValues` (jsonb of exactly the changed fields), `reason`, `createdByAdministratorId`, `createdAt`,
  optional `batchUuid`. There is no update or delete path in code and a database trigger refuses both; a correction is a new
  amendment. A reason is required for `terms-change` and `other`, optional for `extension`.
- **Portal edit.** `ContractEditService.update` writes one `terms-change` amendment in the same transaction and under the same
  lock (`contract:<id>`) as the version bump, with before/after of the fields that really changed; no amendment when
  nothing changed, none on creation. `UpdateContractInput.reason` is therefore required whenever a field changes.
  `effectiveFrom` of such an amendment is the business day of the edit.
- **Field history** (who, when, old, new per field) is the change journal: entity type `Contract`, the contract's id.
  The amendment table is excluded from the journal (it is itself an append-only history). Read the amendments with
  `contractAmendments(contractId)` (`ReadCounterparty`, visible counterparty only).
- **Renewal** (`ContractRenewalService.renew`, mutation `renewContract(id, termMonths | validTo)`, right `ManageContracts`, write
  scope): under the contract lock it sets `validTo`, keeps `validFrom`, bumps the version and writes one `extension` amendment
  with `effectiveFrom` = old `validTo` + 1 day. The new term runs from that day to the new `validTo` and must not exceed the
  maximum term (the maximum applies to one term, not to the total); `termMonths` ends the term one day before the anniversary
  (12 months from 2027-01-01 end on 2027-12-31). An expired contract may be renewed; a terminated one, a contract without a term,
  and an end not after the current one are refused (stable codes `terminated`, `no_term`, `not_after_current`, `over_maximum`).
  No approval is involved.
- **Worklist** `contractsExpiring(withinDays, options)` (`ManageContracts`): live contracts of visible counterparties whose
  `validTo` is within N days (default the expiring setting) or already past, on the shared list filter engine, paged (clamped
  `take`), sortable by number, name, counterparty name, `validTo`.
- **Bulk renewal** (`renewContracts`, permission `BulkRenewContracts`, department-head and general-director, delivered by the
  1.1.143 release grant): see `docs/bulk-operations.md`.
- Not done: attaching files to an amendment (the next step; `contract_file` hangs on the contract only), limit-change
  amendments (slice 5), UI.
