# Contract ownership, term and status (#469, slice 1)

Same model as the counterparty (`counterparty-ownership.md`): a fixed authority per field, never last-write-wins. The
single source is `CONTRACT_FIELD_OWNERS` (`packages/plugins/counterparty/src/contract-ownership.ts`); a new `Contract`
column does not compile until it is listed, and a unit test pins the portal-owned set.

| Owner | Fields |
| --- | --- |
| Portal | automatic renewal flag and its notice period, name, organization, currency, price type (not edited: fixed at the default), contract kind, payment kind, payment delay days, brand manufacturer, active flag, contract date, `validFrom`, `validTo`, settlement mode (`by-orders` / `by-contract`) |
| ERP | credit limit, debt days limit, controlled-individually, effective credit limit, customer-contract flag |
| Local | `erpId`, `uuid`, `number`, `version`, counterparty, contract type, search key |

Contract type is chosen at creation and never edited in mivend, so a non-empty ERP value lands even on an edited contract.

- Identity: immutable `uuid` (backfilled by migration 1791703600000), numeric `number` (instance code + 7 digits from
  `mivend_number_seq_contract`, also given to contracts first created by the stream), `erpId` empty until the ERP answers
  (the card flag `awaitingErp`; such a contract is never offered for an order and is hidden from the customer).
- `version` counts committed portal changes (0 = never edited in mivend, a created contract starts at 1). Only
  `ContractEditService` moves it, under the `contract:<id>` aggregate lock; the stream takes the same lock.
- Numbers: contracts that existed at migration time got the bare 7-digit sequence value (SQL cannot know the instance
  code); new contracts get the instance code plus 7 digits like every other document.
- Credit fields (`creditLimit`, `effectiveCreditLimit`, `debtDaysLimit`, `controlledIndividually`) are returned as null
  to a caller without `ReadCounterpartyCredit`, on reads and on create/update results.
- `priceTypeId` is not a portal decision (the price is held on the partner): optional on create, where the server
  fills the default and refuses another value; on update it must equal the stored value
  (`CONTRACT_PRICE_TYPE_NOT_EDITABLE`). The field is still sent to the ERP and inbound ERP values still apply.
- Status uses the local business day (process `TZ`), not the UTC date.
- The stream fills `contractDate` and `validTo` (event `contract_date`, `valid_until`) on contracts never edited in mivend; there is no term start in the stream, so `validFrom` stays empty, and the ERP's contract number is not stored (`number` is ours). Ended contracts are closed by the daily closer like any other (owner 2026-12-21). The term planner opens no `contract.closing-blocked` task for a term that ended over 30 days ago and at most 200 new tasks per pass.
- `contract_erp` mirrors the last ERP-sent state and is written only by `ContractService.upsertActiveState`.
- Stream rule: a contract with `version = 0` is overwritten as before; once edited (`version > 0`) the stream keeps the
  portal-owned fields and still writes the ERP-owned ones. An ERP tombstone still deactivates the contract even when it was edited in mivend: the ERP deletion is authoritative. The same holds for an ERP `isActive = false` on an edited contract; an ERP `isActive = true` never re-activates it.
- An inbound event whose `external_uuid` is the uuid of a contract created in mivend (erpId still empty, same counterparty) gives that
  row the ERP id under the contract lock (`ContractService.upsertActiveState`), instead of adding a second contract. An echo of another
  counterparty's contract, or of a row that already holds an ERP id, is never matched.
- Term: `validFrom` and `validTo` are mandatory on create and whenever an update touches them (service validation); the columns stay nullable
  for ERP-imported contracts, whose status is `unknown-term`. The maximum term is the global setting
  `contractMaxTermMonths` (default 12) and the "expiring" threshold `contractExpiringDays` (default 30); both are edited
  in the global settings and read by `ContractSettingsService`.
- Status is computed by `contractStatus` (never stored): `terminated` (inactive), `unknown-term`, `upcoming`, `expired`,
  `expiring` (within N days of `validTo`, ends inclusive), else `active`. Exposed as `Contract.status`.
- Immutable once movements exist: counterparty, organization, settlement mode, currency, contract kind. The movement
  signal is `ContractMovementsPort` (one SQL): a settlement entry or balance, or a proforma invoice of the contract's local id,
  or, once the contract has an ERP id, an order that selected it or an ERP sales document of it.
- Organization and currency are checked against existing entities (`ContractReferenceService`) on create and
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
- **Amendment files.** `contract_file` has a nullable `amendmentId` (the amendment table stays append-only and gains no column).
  A file linked to an amendment has the kind `amendment`, and the kind is allowed only with an amendment (both ways checked).
  `uploadContractFile(contractId, kind: "amendment", amendmentId, file)` needs `ManageContractFiles` and a visible
  counterparty as for any contract file; the amendment must belong to that same contract, else `Amendment not found on this
  contract` and nothing is written. A database trigger freezes `amendmentId` and `contractId` of a linked file, so it cannot
  be re-linked or moved. Removal is the ordinary `deleteContractFile`. `contractAmendments` returns each amendment with its
  `files` (one extra bounded query per contract, no N+1); read right is the amendment's (`ReadCounterparty`, visible
  counterparty). Amendment files are deliberately outside the scan logic: the scan is the only kind that replaces a previous
  file, `hasScan`, `withoutScan` and the `hasUnscannedActiveContract` filter look at kind `scan` only, and the contract's own
  `files` list and the customer's `myContractFiles` leave amendment files out. Download is the same `/contract-file/:uuid`,
  limited to staff with `ReadCounterparty` for a visible counterparty (the customer does not get amendment files).
  Every upload refusal carries a stable `extensions.code` (`CONTRACT_FILE_*`, see `contract-file-errors.ts`); the manager
  translates the code (`api/contractFileErrors.ts`) and shows the English server text for a code it does not know.
  The amendment record is append-only but its attachment can be deleted by anyone holding `ManageContractFiles` (the same
  right as for the other contract files); a deletion leaves a trace only in the change journal, so a soft delete for
  amendment files is a candidate for a later change.
- **Scans from the ERP** (`contract-file` stream, `docs/ai/erp-streams-map.md`). Stored as ordinary `scan` files with no
  uploader, so they count for `hasScan`/`hasUnscannedActiveContract`, show in the portal and in the customer's
  `myContractFiles`, and may be TIFF (portal uploads may not). The stream adds beside portal scans and removes only its
  own file; a portal scan upload replaces every contract scan, ERP ones included, and a removed ERP file comes back
  only when the ERP delivers it again.
- Not done: limit-change amendments (slice 5). Commitments are slice 3 below.

## Commitments and consumption (#469 slice 3)

- **Commitment** (`contract_commitment`): portal-owned, never written by the ERP stream. Own `uuid`, numeric `number` (sequence
  `mivend_number_seq_contract_commitment`, document type `contract-commitment`), contract, `kind` (`volume | amount | weight`),
  `scope` (`contract | brand | category`), `brandManufacturerId` (a `Manufacturer.externalId`, scope `brand` only),
  `productCategoryId` (the ERP id of an existing `cat-<id>` category collection, scope `category` only), `target`, `mode`
  (`target | enforced`), optional period and `isActive`. Brand and category are read from existing entities and validated on
  write; no list of brands or categories is kept in code. At most 40 commitments per contract (rows are never deleted,
  deactivation keeps the row).
- **Target** is a positive decimal: quantity in the stock unit (3 fraction digits) for `volume`, money without VAT in the
  contract currency (2 fraction digits) for `amount`.
- **Period**: the contract term by default (both dates null); an explicit `validFrom`/`validTo` pair must lie inside the term
  (inclusive ends). A later renewal moves a default period with the term; an explicit period stays as written.
- **Writes**: `createContractCommitment`, `updateContractCommitment`, `deactivateContractCommitment` need `ManageContracts`
  and the counterparty write scope; a hidden contract answers `not found`; a terminated contract takes no new commitment.
  Every write runs under the `contract:<id>` lock (the same one the contract edit takes) and, in the same transaction, writes
  one `terms-change` amendment with the before/after of the changed fields (keys `commitment.<number>.<field>`) and the
  required reason (same rules as the contract edit). The field-level journal is the change journal (`ContractCommitment`).
  An update that changes nothing writes nothing.
- **`enforced` is stored and exposed only.** A commitment is a minimum, so no order is judged against it; shortfall follow-up
  (daily worker, reminders, a manager task) is designed in `docs/contract-commitment-tracking.md` (not implemented).
- **Consumption** (`ContractCommitmentConsumptionService`): shipped sales of the contract net of returns, without VAT and
  services, counted by the analytics service (`GetOrderTurnoverBySlices`, basis SALES, `contract_ids` and split CONTRACT, contract
  v0.21.0; see `docs/analytics.md`). The key the analytics side knows is the contract ERP id; the slice also names the
  counterparty ERP id, the brand (`manufacturerIds`) or category (`productCategoryIds`) of the scope, and the period (end day
  made exclusive). Server to server only; the counterparty plugin sees the source through `ContractConsumptionPort`, the
  analytics plugin registers `ContractConsumptionAdapter` on bootstrap (the dependency points one way). Calls are bounded:
  40 slices per call, 4 calls per read, the organizations of the asked contracts only.
- **Amounts of one commitment count only rows in the contract currency**; quantities are summed over currencies. Money of
  different currencies is never added.
- **Fail closed**: an analytics failure (not configured, unavailable, timeout, too large) is an explicit
  `ContractConsumptionUnavailableError`, never a zero; a read that needs it fails. A contract without an ERP id (awaiting) or
  without a term has no consumption and says so in `consumption.state` (`AWAITING_ERP`, `NO_TERM`); `INACTIVE` is a deactivated
  commitment or terminated contract; `NOT_READ` is the result of a write (a saved change never fails on a down service).
  "No sales in the period" from a healthy service is a real `OK` with zero.
- **Figures**: `consumed`, `remaining` (never below zero) and `percent` (one fraction digit, may exceed 100, never below 0 when
  net returns are negative), exact decimal arithmetic.
- **UI wording**: terminology.md fixes no word for it, so the portal says "Client purchase commitment" (ru: "Обязательство клиента по закупкам"), and the form opens with a one-line hint and example: how much the client commits to buy under the contract during its term.
- **Reads**: `contractCommitments(contractId)` and `counterpartyCommitments(counterpartyId)` need `ReadCounterparty` and a
  visible counterparty (hidden: empty). The counterparty aggregation covers all its contracts (the three organizations): `totals`
  per kind (amount per currency), the `items` of every contract, and `incomplete` when an item could not be read (such an
  item is missing from the totals, never counted as zero).
- Not done: the order check on `enforced` (slice 5); the link to the sales plan (plan target against commitment amount): no
  per-counterparty plan target read seam exists yet, so it is left as a follow-up instead of a parallel structure; UI (slice 4);
  exchange of commitments with the ERP (mivend-side data).

## Partner commitments (#498)

- **Records** (partners plugin): `partner_commitment` (partner, numeric `number` from `mivend_number_seq_partner_commitment`, `uuid`,
  kind, product scope, currency for `amount`, target, mode, mandatory period, `status` `draft | effective | cancelled`, `version`) and
  `partner_commitment_part`, the tree: a counterparty part and under it contract parts.
- **Rule**: for the partner target and for every counterparty part the children may add up to more (only reported) but never to less.
  A draft may be saved under-distributed; it cannot be put into effect, and an edit in effect that would under-distribute is refused.
- **Narrower parts**: a part may cover fewer products than the level above (all products, then a brand or a category; a category, then a
  subcategory). Parts are added up by their targets, also when their product scopes differ.
- **Period**: a contract part takes the commitment period or explicit dates inside it, and must lie inside the contract term.
- **Contract commitments** are signed only when the commitment is put into effect (one `contract_commitment` per contract part with
  `partnerCommitmentId`, each with its amendment and reason); an edit in effect changes, adds or deactivates them, cancelling
  deactivates them. Such a row is read only on the contract card and in `updateContractCommitment`.
- **Not counted**: a part on a terminated contract, or of a counterparty that left the partner. It may only stay unchanged or be removed.
  Such an outside change can leave a commitment in effect under-distributed; the tree shows the gap.
- **Fact**: the partner fact is the shipped sales net of returns of every counterparty for the days it belonged to the partner
  (`PartnerCommitmentFactPort`, filled by the analytics plugin); a failure is an explicit state, never zero.
- **Access**: read needs `ReadPartners`, `ReadCounterparty` and partner visibility (account owner chain); writes need
  `ManageContracts` and partner write scope. Saving, activating and cancelling need every counterparty of the tree and every linked one
  to be visible; a partially visible tree omits hidden parts, totals and the partner fact.
- **Merge**: every partner commitment of the merged partner (any status) moves to the survivor. `lineage` keeps the former
  holders with the date each stopped holding it, so the fact still counts their sales up to that day. Contract commitments are
  untouched.
- **Split and counterparty move**: the parts of the moved counterparties in commitments in effect whose period has not ended
  follow them into a new commitment of the destination partner (`carriedFromNumber`; target = the sum of the moved counterparty
  parts; same kind, products, period and mode). Signed contract commitments keep their terms and are only re-linked. The source
  target is not changed: it shows as under-distributed until someone redistributes or lowers it. Drafts and ended commitments stay.
  The new commitment's partner fact counts from the day of the move (dated links).
- **Warnings** (`PartnerCommitment.warnings`, never blocking or auto-resolved): another commitment in effect for the same kind,
  products, currency and an overlapping period; under-distribution (null when a counterparty is hidden from the reader).
  A merge of two partners that both hold such a commitment keeps both; the screen shows the overlap for a person to settle.
- **Writers**: every write holds `partner-commitment:<id>`, then the contract locks in id order, and checks `expectedVersion`;
  create also holds `partner-commitments:<partnerId>`. Merge, split and move take both kinds of lock before reading links.
- Reads for other plugins: `PartnerCommitmentReadService` (`list`, `effective`, `get`).

A reader with partial counterparty access sees the partner target (a partner-level figure, like the credit limit) but
no totals, remainder or partner fact, so hidden parts are not given away beyond that.

## Manager portal UI (#469 slice 4)

- **Customer card, Contracts tab**: the contract list with number, term and server-computed status next to the scan column;
  "New contract" (right `ManageContracts`) opens the create form. The list reads the bounded `contracts(counterpartyId)`
  next to the paged scan list; a row opens the contract card at `/contracts/:id`.
- **Contract card** (`/contracts/:id`, right `ReadCounterparty`): header (number, status chip, customer, organization, term and
  days left), Terms, Commitments, Amendments (each with its attached files: name, size, date, download; "Attach a file" and
  delete with `ManageContractFiles`) and the change journal (`ReadChangeJournal`). Portal-owned fields are the edit
  form; credit fields are shown only when the server returns them; the amount and days are mivend's own (intended) values, the ERP echo is restored to them (see "Divergence rule"). Write actions
  (edit, renew, commitments) need `ManageContracts`; without it the card is read only.
- **Forms**: organization, currency, contract type and settlement mode are chosen at creation only. Kinds, payment kinds, types and
  the currency are offered from the values the customer's other contracts already carry (no list is kept in code). The term is
  mandatory and the maximum comes from the global setting. A reason field appears as soon as something changed.
- **Renewal**: one click extends by 12 months (capped by the maximum), or to an explicit end date. The refusal is checked on the
  client with the server rule and the server refusal is translated by its stable code.
- **Commitments**: kind `volume | amount | weight`, scope contract, brand or category. The category is picked through a bounded server
  search over the `cat-` category collections (name search, 30 results, never the whole tree; the stored value is the ERP id,
  the slug without its prefix); a stored category shows its path. `AWAITING_ERP`, `NO_TERM`, `INACTIVE`, `NOT_READ` and an unavailable consumption
  are text, never a zero.
- **Register** `/contracts` (`ReadCounterparty`, #553): `contractsRegister(options)` lists every contract, of any status, of the
  counterparties the caller may see (the same visibility scope as the counterparty contracts tab), on the shared filter engine:
  number, counterparty, manager, organization, type, kind, payment kind, currency, active, term (contract date, valid from/to,
  "no term"), scan present and scan confirmed, credit limit, debt days limit, payment delay and `debt`. `debt` is the settled
  balance of the contract in the settlement ledger; an overdue amount per contract is not stored, so there is no overdue
  filter. Renew is a row action for `ManageContracts`. The old `/contracts/expiring` link redirects to the register with the
  term filter (ends within 30 days) and the soonest end first; the bulk renewal select step keeps `contractsExpiring`.
  The bulk operation `renewContracts` (right `BulkRenewContracts`) reuses the same table as its select step.
- **Request limit change** (`ManageContracts` and `ReadCounterpartyCredit`; active contract that the ERP already holds): a
  button on the card opens a modal with the current limit and days, the new limit and days (prefilled with the current
  ones; only figures that differ are sent) and a justification (40..4000 characters, a constant, enforced by the server and
  the form). The edit form never touches limits. A debounced
  `contractLimitChangePreview` runs while the user types: the derived counterparty total (before and after) is shown, a
  higher level cap breach is shown in plain words by violation code (`PARTNER_AMOUNT_EXCEEDED`, `PARTNER_TERM_EXCEEDED`,
  `COUNTERPARTY_DAYS_EXCEEDED`) and sending stays disabled while any violation stands or a newer preview is pending. A
  partner-level breach is worded neutrally, as the server gives no cap. "Also change another contract of this counterparty"
  adds contract lines (active, same currency, known to the ERP) to the same request, which is how a transfer between
  contracts or a raise of the main contract's term is made; the counterparty line is derived by the server and never
  edited. On success the card shows the request number.
- **Client picture and justification helper** (same modal): above the form a read-only "Client picture" block (collapsed on
  narrow screens) shows what the approvers will see: debt, overdue (amount, oldest days, documents), turnover for 12 months,
  average check, how much of the total limit is used (debt plus open deferred orders, in percent, with a bar), and two bars
  for the last 30 days against the 30 before. A figure with no source is a dash, never zero; if the picture cannot be loaded
  the request can still be sent. Below, the justification field says what a good text contains and offers "Insert template"
  (four sections to complete: reason, expected monthly turnover and why, payment discipline, what happens without the
  change; it is appended after text already typed) and a collapsible worked example with generic placeholders. Sending waits
  for 40 characters and for every `<...>` section of the template to be replaced. Below the bars a small column chart shows the net sales
  of the last 12 calendar months (the current one included, oldest first) in the contract currency, with a screen-reader
  text list of the same values; when the series is unavailable the block says so instead of drawing zeros.
- **Limit change requests** panel on the card (`ManageContracts`): number, status chip by code (`submitted`, `approved`,
  `rejected`, `returned`, `cancelled`, `stale`; a stale one shows the server's reason), dates and the figures per line. Lines
  whose figures the server masks (no `ReadCounterpartyCredit`) are left out, never shown as zero. Reloaded after a request.
- **Contracts tab listing (backend, `ContractFileReadService.contractsOf`)**: it lists `isCustomerContract = true` contracts and
  those with no ERP id yet (portal-created, flag still null until the ERP echoes). The "without scan" chip keeps only flagged
  contracts, matching the counterparty-level scan flag.
- **Create form lists**: currency by code from the channel's available currencies, organization by ERP id, price type by
  `PriceType.externalId` (now exposed on the admin `PriceType`); contract kind, payment kind and type are free text with
  suggestions from the customer's other contracts, so a customer without contracts can still get one.
- Amendment and journal lines of contracts and commitments show translated field names and coded values (kind, scope, mode).

## Outbound to the Integration Service (#469, slice 5a)

Each committed create, update and renewal of a contract publishes `ContractVersionedEvent(uuid, version)` (the Vendure
event bus delivers it only after the transaction commits, so a rolled back change publishes nothing). The versioned
entity framework in `erp-integration` (shared with the trading point and the counterparty: listener, reconciler,
recovery) turns it into one outbox row of type `contract.changed`, sent as plain protobuf `ContractCommand`
(`contract_snapshot`) to `mivend.contract.commands.v1`.

- Key: the ERP id once the ERP issued one, the contract `uuid` until then. Idempotency is `uuid` + `version`: one
  outbox row per pair, a late older event sends nothing, a newer version supersedes an older row still waiting.
  `version` in the message is `contract.version`.
- The snapshot is the whole portal-owned record read at send time, never a delta. An absent optional field means
  "leave unchanged" for the ERP. Always sent: `name`, `counterparty_id` (the counterparty ERP id), `organization_id`,
  `number`, `contract_type`, `contract_date`, `price_type_id`, `payment_kind`, `payment_delay_days`,
  `brand_manufacturer_id` (when set) and `is_active` (false sets the ERP deletion mark).
- A create (no ERP id yet) also sends `contract_kind`, `settlement_mode` and `currency_id` (resolved from the currency
  stream by code; a currency not synced yet records a skipped row that recovery rebuilds). Once the ERP holds the
  contract those three are not sent, because the ERP refuses to change them after movements.
- `credit_limit` and `debt_days_limit` are decided in mivend (see the limit change section) and mirrored by the ERP. They are sent only while `Contract.creditChangeVersion` is set, that
  is for values written by an approved limit change (next section), never on a plain create, edit or renewal; the ERP
  stream write of the contract clears the marker, which is how the ERP's confirmation is recognised. Term (`validFrom`, `validTo`) and commitments are portal-local and not in the snapshot; a
  renewal still bumps the version and publishes an unchanged snapshot.
- The order date against the term is the order check `erp.order-date-in-contract-term` (`docs/order-contracts.md`, check 3), a
  warning by default; a contract without a term never triggers it.
- The ERP echo (`ContractChanged.external_uuid`) is matched in `upsertActiveState` as described above; nothing in
  mivend waits for it.

## Credit limit change through the approvals service (#469, slice 5b)

Credit limit and term (`creditLimit`, `debtDaysLimit`) are decided in mivend (owner, 2026-12-26: mivend is the source of
truth; 1C only shows them and its edits are the source of drift). Each applied change also stores the pair apart from the
ERP's echo in `intendedCreditLimit`, `intendedDebtDaysLimit` and `intendedVersion` (the contract version that wrote it, the
key of one idempotent re-send); the echo keeps writing `creditLimit`/`debtDaysLimit` ("what 1C shows"). Changes go through the
approval `contract.credit-change` (`docs/external-approvals.md`) or the initial-limits tool; no edit path writes them otherwise.
### Divergence rule (owner 2026-12-26, #352)

mivend, not the ERP, is the source of truth for the credit amount and term of a contract: the ERP lets users edit them, so
its echo can drift. The worker `contract-limit-reconcile` (scheduled every 15 minutes on central, only with
`LIMIT_RECONCILE_ENABLED=true`; script `dist/scripts/limit-reconcile.js --dry-run|--live [--max-per-run=N]`) takes active
contracts whose echoed amount or days differ from the intended pair and, under the contract lock, writes the intended pair back
(version bump, `limit-change` amendment "Restored after the ERP changed the limit or term", `ContractVersionedEvent`, so the
snapshot carries it to the ERP) and one row in `contract_limit_reconcile_log` (observed and restored values, sent version).
A null intended side is no intent and is never restored. A contract waiting for its own echo (`creditChangeVersion` set) is
skipped, and the same observed values are not restored twice within 10 minutes (a stuck ERP gets no flood). Each run is capped
(default 100, `capped` in the report); it is idempotent: after the restore the echo equals the intent. Chain rule: a partner
whose amount is below the sum of the limits of its counterparties' credit contracts, or whose term is below their longest, is
raised to cover them (never the contracts lowered), with a `credit-change` row in the partner structure log.

### Initial limits (one-off, #352)

A partner with no credit figure and no positive limit on any active credit contract of its open counterparties gets figures
without an approval (owner 2026-12-26). Scope: only counterparties whose ERP group is the given group or one of its subgroups
(`--group=ERP_ID`, required; the whole subtree). Per counterparty: amount = max(average check of the last 6 months + 10%,
monthly turnover / 6) up to whole thousands, from `settlement_turnover_daily` (monthly turnover = the 6 months / 6); a
counterparty with no sales or returns above sales in the window is skipped (no history). Term = the median payment days of
`GetPaymentCycle`, at most 5, 3 days without enough data. Only counterparties below 200,000 a month are applied; above that
they are listed for manual review. The counterparty's main contract (else the lowest-id active credit contract) carries the
figures; a counterparty without an open credit contract is reported and skipped (no contract is created here: a contract
created in mivend is published to the ERP as a create). The partner gets the sum and the longest term. Script
`dist/scripts/initial-limits.js --dry-run --group=ID` prints the plan with a summary (counts per category; min, average,
median, p90, max and total of the amount in RUB and of the term in days); `--report-dir=DIR` writes `before.tsv`. `--live` needs
`--partner=ID` or `--max-partners=N` and `--report-dir`: it applies one partner per transaction under the partner lock (the
candidate and group rules are judged again there, so a rerun changes nothing) through the same write as an approved change
(version, intended pair, `limit-change` amendment, ERP snapshot) with one `credit-change` row in the partner structure log,
then writes `after.tsv` (same columns as `before.tsv`, to diff), `result.tsv` (per counterparty: limit and days before and
after, monthly turnover, rule) and `summary.json`.

### Divergence rule (owner 2026-12-26, #352)

mivend, not the ERP, is the source of truth for the credit amount and term of a contract: the ERP lets users edit them, so
its echo can drift. The worker `contract-limit-reconcile` (scheduled every 15 minutes on central, only with
`LIMIT_RECONCILE_ENABLED=true`; script `dist/scripts/limit-reconcile.js --dry-run|--live [--max-per-run=N]`) takes active
contracts whose echoed amount or days differ from the intended pair and, under the contract lock, writes the intended pair back
(version bump, `limit-change` amendment "Restored after the ERP changed the limit or term", `ContractVersionedEvent`, so the
snapshot carries it to the ERP) and one row in `contract_limit_reconcile_log` (observed and restored values, sent version).
A null intended side is no intent and is never restored. A contract waiting for its own echo (`creditChangeVersion` set) is
skipped, and the same observed values are not restored twice within 10 minutes (a stuck ERP gets no flood). Each run is capped
(default 100, `capped` in the report); it is idempotent: after the restore the echo equals the intent. Chain rule: a partner
whose amount is below the sum of the limits of its counterparties' credit contracts, or whose term is below their longest, is
raised to cover them (never the contracts lowered), with a `credit-change` row in the partner structure log.

### Initial limits (one-off, #352)

A partner with no credit figure and no positive limit on any active credit contract of its open counterparties gets figures
without an approval (owner 2026-12-26). Per counterparty: amount = max(average check of the last 3 months + 10%, monthly turnover / 6)
up to whole thousands, from `settlement_turnover_daily` (monthly turnover = the 3 months / 3); term = the median payment days of
`GetPaymentCycle`, at most 5, 3 days without enough data. Only counterparties below 30,000 a month are applied; above that they
are listed for manual review. The counterparty's main contract (else the lowest-id active credit contract) carries the figures;
a counterparty without one is reported and skipped. The partner gets the sum and the longest term. Script
`dist/scripts/initial-limits.js --dry-run` prints the plan; `--live` needs `--partner=ID` or `--max-partners=N`, applies one
partner per transaction under the partner lock (the candidate rule is judged again there, so a rerun changes nothing) through the
same write as an approved change (version, intended pair, `limit-change` amendment, ERP snapshot) and writes one `credit-change`
row in the partner structure log with the before and after.

- **Caps**, separately for the amount and for the days: partner >= counterparty >= contract. The counterparty limit is the
  derived pool (sum of its active non-flagged contract limits, `docs/payments.md`), so the amount needs one extra check:
  the sum of the partner's counterparties' limits (this one replaced by the new pool) must not exceed
  `Partner.creditLimitAmount` when set. Days: a contract's days must not exceed the counterparty's (the main contract's
  `debtDaysLimit`), and the counterparty's days must not exceed `Partner.creditTermDays` when set. Null partner fields mean
  no cap on these change requests only (at an order an empty or 0 partner limit means no credit, prepayment). Only figures the request touches are judged; an existing breach elsewhere does not block an unrelated request.
- **Types without renewal (#550).** `contract_type_setting.autoRenewalAllowed` (data, default true; false for the non-credit types by migration). For such a type `updateContract` refuses `autoRenewal: true` (`Auto-renewal is not provided for this contract type`), the renewal job skips it, and the form hides the renewal fields. The migration switched the flag off on existing contracts of those types with one `contract_amendment` entry each. Query `noAutoRenewalContractTypes` feeds the form.
- **Refusal**: a request that would break a higher cap is not sent; the error names the figure and by how much it is exceeded and
  says what must change above (the main contract in the same request, the partner by its own request first). A partner-level breach is worded neutrally (only the excess, no partner name or
  absolute cap, and `cap`/`requested` are empty), because the caller may not see the partner. The other counterparties' share of the partner
  amount is summed from their active non-flagged contract limits (not the stored pool, which lags the job). The contract approval has no partner level, so such a
  request is refused until a partner credit change request is approved.
- **Way out**: the preview's `upperLevels` names the main contract and the days it needs, and the partner step: figures judged
  with the main contract already raised, shown only to a caller who may see the partner, else why they cannot file it
  (`NO_RIGHT`, `OUT_OF_SCOPE`, `NO_ERP_ID`). The partner card opens its request prefilled from `creditAmount`/`creditDays`.
- **Partner fields** `creditLimitAmount` (numeric 18,2) and `creditTermDays` are read-only on the admin `Partner` type, journaled,
  and have no edit API; only the future approved partner path writes them. Backfill from existing data is a separate task.
- **API** (preview and request need `ManageContracts` and `ReadCounterpartyCredit`, plus counterparty write scope; the list needs `ManageContracts` and masks amounts and days to null without `ReadCounterpartyCredit`): `contractLimitChangePreview(input)` (violations, no write),
  `requestContractLimitChange(input)` (justification required, 1..99 contract lines, decimal limit up to 2 digits, days 0..36500),
  `contractLimitChangeRequests(contractId | counterpartyId)`. Justification length is 40..4000 (`MIN_JUSTIFICATION`).
  `contractLimitChangeContext(contractId)` (resolver in the external-approvals plugin, next to the service that builds the
  approval's `creditQuality`) is read-only: the same figures plus `turnoverLast30Days`, `turnoverPrev30Days`,
  `openDeferredOrders` (the deferred-exposure service, in the channel currency: null for a contract in another currency, and
  then `limitUsedPercent` is null too, as is `turnover12m` when the metrics currency differs), `currentLimit` (total of active
  contracts that are not individually controlled; individually controlled limits are outside the pool and the percent) and `limitUsedPercent` (null without a limit; average check null without sales documents). `turnoverSeries` is
  `[{month, amount, orderCount}]`, 12 entries, months filled with zero, from one analytics read (`ClientTurnoverSeriesService`
  in the analytics plugin: `GetOrderTurnoverBySlices`, basis SALES, granularity MONTH, UTC month borders, one slice for the
  counterparty ERP id, organizations in the usual groups, rows of the contract currency only). The organization groups are read one after another
  within a budget of `MAX_CALLS_PER_READ` calls. It is null when the call fails, the groups exceed the budget, the
  counterparty has no ERP id, or analytics returned sales only in other currencies than the contract's, never zeros; a
  counterparty without any sales rows gets twelve zero months; it is not cached. `orderCount` is always null:
  the sales document count is not reliable (#460). The read is a system fact after the counterparty scope check, so it does
  not need `ReadAnalytics`. Contracts must have an ERP id, be active and share one currency.
- **Request record** `contract_limit_change_request` (uuid = approval `documentId`, number from `mivend_number_seq_contract_limit_change`,
  version, status `submitted | approved | rejected | returned | cancelled`, lines, justification, initiator) plus
  `contract_limit_change_target`, whose unique partial index allows one open request per contract. Filing runs under the
  `contract-limit-change:<counterpartyId>` lock in one transaction with the outbox row.
- **Apply** (`ContractLimitApplyService`), on `approval.completed` approved: per contract, in id order, under `contract:<id>`: set the
  changed figures, bump `version`, set `creditChangeVersion`, append a `limit-change` amendment with before/after, publish
  `ContractVersionedEvent` (the snapshot then carries `credit_limit` and `debt_days_limit`). - **Stale**: under the partner lock (`contract-limit-partner:<id>`, else a per-counterparty lock; request lock first, then partner, then contract locks) the apply
  re-judges the caps on the values stored now plus this request, and compares each changed figure's stored value with the request's baseline. A cap that
  would now break (another approved request, a lowered partner cap) or a figure the ERP changed since makes the request `stale` with that reason; nothing is
  written, its targets close, a redelivery is a duplicate.
  Any other outcome (rejected, returned,
  `approval.cancelled`) only closes the request. A redelivery, or a result for another version, changes nothing. The counterparty
  pool and days follow from the contracts on the next credit limit job run.
- Not here: the "Request limit change" button, the partner-level line and partner approval path, the partner backfill.

## Contract types outside the credit figures (#492)

An equipment contract is an ordinary contract whose ERP **contract type** says so; there is no separate contract kind.
Which types are outside credit is data: table `contract_type_setting` (`code` = the contract type value as the ERP sends
it, `nonCredit`), seeded by migration 1791809000000. A type without a row is an ordinary credit type; a change of the
table is a data change, not a code change. There is no edit screen yet.

A contract of a non-credit type (one SQL rule, `creditContractSql`):

- is not in the counterparty pool, has no `effectiveCreditLimit`, and as the main contract gives no payment delay days;
- is not in the partner's initial figures, live credit state, approval payload or the "other counterparties" amount of a
  limit change, and its days are not capped by the counterparty term;
- takes no counterparty payment term in the settlement aging: its documents have no due date unless the entry carries its own,
  and its opening balance has none, so nothing of it is overdue; the debt itself stays in the balance and the totals;
- takes no order: it is not offered, selected or resolved as an order contract; an earlier order that selected it does not
  count in the open deferred exposure.

The stored pool and delay days follow on the next run of the credit limit job. It is stored, edited and published like any
contract (the command always carries `contract_type`), with a translated label by code in the portal and a filter on the
expiring contracts list.

Not covered: the ERP credit balance still includes debt of such contracts; the printable form, the required signed copy
and the shortfall notices are later stages.

### Equipment block

Portal-owned columns of a contract of a non-credit type, never written by the ERP stream: `equipmentValueMinor` (whole minor
units of the contract currency), `equipmentWriteOffPercent` (0 to 100, up to two decimals) and the existing
`brandManufacturerId`. Edited through `updateContract` like the renewal flag (right, scope, lock, version, `terms-change`
amendment with reason, change journal); a credit type refuses them. A value needs a brand and a percent, a percent needs a value.

The block is computed on read, nothing running is stored:

- **Brand turnover** = shipped sales net of returns of the counterparty, all its contracts, for the brand, in the contract
  currency, from the contract start to today (to the term end once it passed). It is read through `ContractConsumptionPort`
  with a request that names no contract (the port's `contractErpId` may be null: all contracts of the counterparty), so the
  equipment contract, which has no ERP id, does not need one.
- **Written off** = percent of that turnover, whole minor units rounded down, never above the value; **remaining** = value
  minus written off; **term end** = `validTo`; **shortfall** = remaining once the term has ended, otherwise empty.
- A turnover that cannot be read, for any reason, gives state `UNAVAILABLE` with empty figures, never zeros; the value is at most 15 digits.
- Shortfall notice: once the term has ended with a shortfall in state `OK`, the same planner task as the commitment notices files one `commitment.non-fulfilment` request per contract (`docs/external-approvals.md`, "Equipment shortfall notice"); managers hear only through Work.
- Known limit: two equipment contracts of one counterparty and brand are each written off by the whole brand turnover, it is not split between them.
- Visibility: the partner finance tab shows the blocks of all open counterparties of a partner to a holder of `ReadPartners` and `ReadCounterpartyCredit`
  within the partner scope (intended, partner-wide); the counterparty and contract queries need `ReadCounterpartyCredit` and the counterparty's own visibility.

It is its own section: the partner and counterparty credit state and the credit-change approval show it apart from the goods
figures and it is never added to a pool, a term or an exposure. The pinned approval contract has no field for it, so the
approval carries it as a bilingual line at the start of `justification`, like the funding shares of a grant
(`docs/external-approvals.md`).

## Renewal flag (#497, slice 1)

- Portal-owned columns `autoRenewal` (boolean, default false: existing contracts do not renew) and `renewalNoticeDays`
  (days to refuse before the end; set exactly when `autoRenewal` is on, whole days of one or more, empty otherwise).
  The ERP stream never writes them.
- Edited through `updateContract` (`autoRenewal`, `renewalNoticeDays`), so it keeps the `ManageContracts` right, the
  write scope, the `contract:<id>` lock, the version bump, the `terms-change` amendment with its required reason and the
  change journal. A created contract starts without renewal. Shown on the manager contract card and edited in the contract dialog.
- Still missing: blanks, e-signature. Reminders: "Term tasks" below. Renewal itself: "Automatic renewal" below.

## Automatic renewal (#497, slice S2)

- **What happens**: the central-only task `contract-auto-renew` (daily 04:30, before the closer) extends `validTo` by one
  term of 12 months for a contract that is active, not finished, with `autoRenewal` on and `renewalNoticeDays` set, whose last
  refusal day (`validTo` minus `renewalNoticeDays`) is over and whose term has not ended. The new term starts the day after
  the old end (a term ending 2026-12-31 now ends 2027-12-31). The rule is `isDueForAutoRenewal`.
- **Trace**: under `contract:<id>` it bumps the version (the ERP contract update follows as for any edit), writes one
  `extension` amendment (reason "Automatic renewal: the refusal notice date passed", no actor) and the change journal keeps
  the old and new `validTo`. A second pass changes nothing: the new end puts the next refusal day a year ahead.
- **Refusal** is switching `autoRenewal` off through `updateContract` before the last refusal day; after it, the same
  switch stops the renewal after the new term. The expiry reminder (Term tasks) names that day.
- **Held, never renewed**: a contract of a blocked counterparty or of a counterparty whose open partner is not active is
  counted as `held` and left alone; a renewing contract whose term already ended is left to staff (it stays in the
  expiring worklist); one longer than the maximum term of one term fails and is logged.

## Contract blank model (#497 item 4, owner decisions 2026-12-30)

- **One framework supply contract** with fixed text, signed once. Order channels (site, manager, operator, phone, visit) are
  listed in it; an order is accepted when we confirm it (proforma invoice or order confirmation), with no separate paper
  per order. The price is the price list and price type in force at confirmation. The default payment is prepayment.
- **Every other term** (deferred payment, commitments, rebates, special terms) is a separate optional annex, signed, never
  enumerated in the contract text (one general clause only). The credit limit is set by the supplier and changed by notice
  through an approval; it is not written as an amount in an annex. The contract has no penalty for a commitment shortfall
  (the approval decides). Periods are fixed (delivery, payment, claims, order confirmation, term).
- **Auto-renewal stays**, so the platform must really renew (today the flag is only stored and the closer ignores renewing
  contracts). The blank text itself is drafted outside the repo and reviewed by the owner; no party names in the repo.
- **Work list**: (1) data gaps: signer and authority basis, signing channel (paper or portal) and date, template version,
  termination reason and date, VAT rate, delivery terms, notice e-mail or EDO id; (2) real renewal; (3) annex print forms as
  separate numbered documents (`docs/identifiers.md`), ru and en (slice S3 below); (4) the signed scan of the main contract is required by
  default (a contract without one is flagged on the manager card and never blocks orders; the default is yes, confirmed; the flag is read through the counterparty contract list, so it shows only to a caller with `ReadCounterparty`).

## Legal details of the contract (#497, slice S1)

- Ten mivend-only columns on the contract (`local` owner: neither the ERP stream writes them nor the ERP update carries
  them): `signerName`, `signerBasis` (authority basis: charter, power of attorney, ...), `signingChannel` (`paper` or
  `portal`), `signedOn`, `templateVersion`, `vatRatePercent` (0-100, two decimals), `deliveryTerms`, `noticeEmail`,
  `terminatedOn`, `terminationReason`. All are optional; the print forms (S3) read them.
- The EDO id is not a contract column: it lives on the organization and on the counterparty (`edoId`, optional, printed in the
  requisites; the former `contract.noticeEdoId` was dropped with the owner's word). The organization also holds the portal-owned
  `signerBasis` (authority basis of the head) and `email`; the head's name and position come from the ERP `signatories`, never typed.
- Contract print placeholders are required by default (an empty value refuses the print by name); only `organizationEdoId`,
  `counterpartyEdoId` and `counterpartyKpp` are optional and print a dash when empty.
- Edited only through `updateContract` like the renewal flag: `ManageContracts`, write scope, `contract:<id>` lock, version
  bump, one `terms-change` amendment with the required reason, the change journal. A blank value clears a field; a field
  not sent is left as it is. Checks: channel one of the two, dates real, e-mail shaped, VAT in range, text length caps.
- Shown on the manager contract card in its own panel "Legal details" with an edit dialog (same reason rule).

## Printed contract forms (#497, slice S3)

- **Four template kinds** on the existing document template mechanism (`docs/rebate.md` "Document templates": the body is
  uploaded and approved in the portal, kept in the files bucket, never in the repository; real text never enters a test or doc):
  `contract-framework` (the framework supply contract), `contract-deferred-payment` (annex: days of deferral), `contract-commitment-annex`
  (annex: the contract's active commitments), `contract-supplementary-agreement` (the terms one contract change moved, before and after).
  Special terms and rebate agreements keep their own kinds. The offset act is left out until the ERP provides counterclaims.
- **Values** are read from the contract, never typed: our organization requisites (by the contract organization's ERP id), the
  counterparty (full legal name, else short), the contract and its S1 legal details. A used placeholder whose value is empty
  refuses the print by name (`TEMPLATE_VALUE_MISSING`), so a framework contract prints only once its legal details are filled.
  The credit limit is never a placeholder; `...Ru`/`...En` pairs exist where a value is words (automatic renewal).
- **Print** is `printContractDocument(contractId, kind, amendmentId?)` (`ManageContracts`, contract visible to the caller);
  `contractDocuments(contractId)` lists (`ReadCounterparty`, newest first, at most 200) with `downloadUrl`
  `/contract-document/<uuid>`; any refusal on download is the same 404. Each print is a new row of `contract_document` with a
  digits-only number from `mivend_number_seq_contract_document`, and the PDF kept in the files bucket under
  `contract-documents/<uuid>.pdf`; it is never re-rendered with a newer text. The number is taken before the render, so a failed render or save skips it
  (numbers are never reused).
- **Refusals with codes** (`CONTRACT_FORM_*`): unknown form, contract not visible, supplementary agreement without a change or
  with a change of another contract, a change that moved no term, an annex with no active commitments.
- Manager card: the panel "Printed contract forms" prints each form (disabled with a note naming `ManageContracts` without it),
  picks the contract change for the supplementary agreement and lists the prints.

## Closing an ended contract (#497)

- **Finished** is the local column `finishedOn` (the term's end date). It is not `isActive = false`: that is sent to the ERP
  as a deletion mark. The stream never writes `finishedOn`, so it cannot reopen a finished contract; closing bumps no
  version and publishes nothing. Nothing is deleted, and `Contract.status` stays `expired`.
- **Who is due**: active, `autoRenewal` off, `validTo` before the local business day, not finished. The central-only task
  `contract-closer` (daily 05:00) takes each under `contract:<id>`, re-reads it and, in one transaction, closes the
  dependents and then the contract. There is no grace period (owner): the expiry reminder is the warning, and the first
  pass after the end date closes the contract unless it is held. A held one stays renewable.
- **Reopening**: a finished contract whose `validTo` is today or later, or which now renews by itself, loses `finishedOn`,
  and the commitments closed at that date lose `closedOn` (deactivated ones are untouched). It runs under the same lock, in
  the daily pass and in every stream write of the contract. The ERP's `validUntil` is not read into `validTo` today.
- **Dependents closed**: commitments get `closedOn` = the end date and stay `isActive`, so their figures and the partner
  fact keep counting them. Amendments and files are history and are not touched.
- **Held open**, with the reason codes in `closeBlockers` (read through `ContractCloserService.blocked`, a system read for
  the follow-up task):
  - `open-debt`: a non-zero reconciled balance, or, with no balance at all, documents that do not net to zero;
  - `open-documents`: a placed order not shipped, delivered or cancelled, or an unposted ERP sales document;
  - `open-rebate-agreement`: a covering agreement still in its period (checking, approval, active or suspended) for which this
    is the only live covered contract (interim until #484, `docs/rebate.md`). With another live covered contract the ended
    one closes and the agreement is left as it is;
  - `open-special-terms`: terms against its commitment, not yet ended, that are undecided or run past the contract's end;
  - `open-limit-change`: a limit change request waiting for approval.
- Other plugins answer through `ContractDependentRegistry` (counterparty plugin). The same pass first ends every active or
  suspended rebate agreement whose `periodTo` is before today (tail accrual booked first, under `rebate-agreement:<uuid>`);
  settlement still runs for ended agreements. A running agreement or special term is not ended by the closer, and a running special term still holds the contract. Accrual does
  not read `rebate_agreement_contract`; the covered list only drives signed documents.
- A finished contract takes no order, renewal, edit, commitment write or limit change and leaves the expiring worklist.
- **Credit**: it is out of the limit pool, effective limits, delay days and partner credit figures (`limitContractSql`); the
  stored pool and days follow on the next credit limit job, and reopening brings it back. Deferred exposure is unchanged.
- Not locked against: orders, settlement documents and rebate writes do not take `contract:<id>`, so one that arrives
  during or after the pass lands on a finished contract.

## Term tasks (#497)

Tasks about a term live in the Work service only (`contract.expiry`, `contract.closing-blocked`, contract 6.45.0); code
in `packages/plugins/external-approvals/src/contract-term/`, central only, planned every 5 minutes.

- Deadline: the last refusal day (`validTo - renewalNoticeDays`) under auto-renewal, else `validTo`. Thresholds are the
  global setting `contractReminderDays` (unset = 14 and 7, empty = no reminders). Each newly reached threshold, or a
  changed mode or deadline, sends the next revision.
- The task goes to the counterparty's assigned manager (else `managerErpId`) and keeps that person while open.
- The reminder is closed when the term changes, the contract stops being live or the deadline passes. A contract the
  closer holds open gets the blocked task with its reasons, closed when the contract finishes or the term changes.
- Keys: `<contract uuid>:<end date>`, plus `:blocked` for the blocked kind (Work keys by source and key, not kind).
  A task a person ended is not opened again; one mivend withdrew returns under `...:2`.

## Equipment annex (#492)

Equipment handed over on a non-credit contract is documented by an issued contract form (rows of `contract_document`,
numbered from the `contract-document` sequence, QR on every page, PDF in the private bucket, upload override per kind):

- **Annex** (`contract-equipment-annex`), issued from the equipment block of the contract card (`issueEquipmentAnnex`,
  `ManageContracts`, contract visible to the caller). The equipment list is free text typed in the dialog; the value, share,
  brand and term come from the contract equipment terms and the annex prints no unrepaid amount. Refused without
  the equipment terms, without the description, or while the brand turnover cannot be read (never zeros). The printed terms
  are kept on the row (`annex*` columns) so the unrepaid part at the term end can be computed later.
- Columns: the `annex*` terms and `previousAnnexUuid` come from migration 1791897000000; the act columns (`actState`, `actDetails`, `actAnnexUuid`, `actOutcome`, `settledByActUuid`, `settlement`, `settledAt`, `returnedEquipment`) and the partial unique index on `actAnnexUuid` come from migration 1791905000000.
- **Settlement act** (`contract-equipment-settlement-act`, `issueEquipmentSettlementAct`, `ManageContracts`), issued after the
  annex term with an unrepaid part of at least one minor unit. The parties choose the outcome: `write_off`, `carry_over`
  (brand, share and term of the next annex are typed) or `return` (free text of the returned equipment). Issuing only files
  the act with `actState = pending` and freezes its facts in `actDetails` (amount, equipment figures, `carryOverCount`, the
  reserved next annex); the annex is **not** settled and no next annex exists yet. Under the lock `equipment-annex:<uuid>` a
  second act is refused while one is pending (`actPending`) or after the annex is settled; the unique index on the annex uuid
  covers states `pending` and `approved`, so a voided act frees the annex.
- **Approval** (Work kind `equipment.settlement`, contract 9.2.0, `docs/external-approvals.md`): every outcome goes through
  the external service, no local sign-off. States of the act: `pending` (waiting for approval), `approved`, `voided` (shown as
  rejected), `cancelled` (withdrawn or cancelled in Work; frees the annex like `voided`). The answer is applied by `EquipmentSettlementApplyService` under the same annex lock: `approved` marks the annex
  settled (outcome, time, act uuid) and, for `carry_over`, issues the next annex in the same transaction (value is the unrepaid
  part, `previousAnnexUuid` links it, and it takes the uuid and number reserved at issue, so the number printed on the act and
  sent to Work is the real one); `rejected` voids the act and leaves the annex open for a new act; `cancelled` does the same with state `cancelled`. The manager withdraws a pending act (`withdrawEquipmentSettlementAct`) only before it was sent to Work or after Work refused the request terminally (4xx, or an unusable not-required, which the sender turns into a visible failure), else `actAlreadySent`; a terminal refusal also cancels the act on its own (`docs/external-approvals.md`).
  `ContractDocument` is journaled (change journal scope), so every act transition (pending, approved, voided, cancelled) and the annex settlement are recorded as ordinary row changes. An answer for an unknown, voided
  or already approved act changes nothing and is logged. `carryOverCount` sent to Work is the number of earlier carry-overs of
  the debt: the annexes behind this one in the chain of `previousAnnexUuid` links (0 for an original annex; set for carry-over only,
  Work refuses it for the other outcomes).
- The sentence of the chosen outcome is built from `settlement-act-outcomes.ts`; the frame around it is the template body.
- **Signed copies.** Both forms are contract forms: the signed paper is attached to the contract as the scan, and the
  contract-level predicate `hasVerifiedSignedCopy` (`docs/client-form-contracts.md`) counts it; there is no per-kind
  predicate and the scan-verification route of #548 B is not built yet.
