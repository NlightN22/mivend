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
- Not in this slice: outbound events, amendments, commitments, renewal, UI.
