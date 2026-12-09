> Target architecture: `docs/architecture/spm/`. This document describes the current implementation until the migration slices land;
> where they differ, the architecture set wins for new work.

# Counterparty ownership and the return path (#368)

The ERP and mivend both hold a counterparty. A fixed authority per field decides who may change it, never
last-write-wins (see `architecture.md`). The single source in code is `COUNTERPARTY_FIELD_OWNERS`
(`packages/plugins/counterparty/src/counterparty-ownership.ts`); a new `Counterparty` column does not compile until it
is listed there, and a unit test pins the portal-owned set.

| Owner | Fields | Inbound stream |
| --- | --- | --- |
| ERP | activity status (`isActive`), credit limit, credit balance, payment delay, price type, main contract id, main bank account id, ERP manager reference (`managerErpId`), ERP department (`departmentId`) | keeps writing them on every event |
| Portal | names, full name, inn, kpp, ogrnip, okpo, legal type, legal form, region, legal and factual address, phone, official e-mail, group label, owner (`assignedManagerId`), team members, contact infos | seeds them on the first arrival, then never writes them |
| Local | `erpId`, `version`, `branchId`, `branchOverrideId`, `creditTermOverrideExtraDays` | never set by the stream (branch and department stay derived from the ERP department and the manual override) |

- `counterparty_erp` is the mirror: the last state the ERP sent, written only by the stream (`CounterpartyErpMirrorService`),
  keyed by ERP id. The migration seeds it from the existing records.
- The head counterparty reference (`holdingErpId`, `holdingName`, from the event's `holding_id`/`holding_name`) lives only
  on the mirror and is ERP-owned: absent keeps the stored value, empty becomes null, a self reference is stored as sent.
  `Counterparty` has no such column, so `COUNTERPARTY_FIELD_OWNERS` and the outbound command are unchanged (#473).
- First arrival creates `counterparty` from the event, seeds the team from the other managers in `managerIds` (role
  `observer`) and the contact channels. Afterwards an event only fills an empty owner; a portal reassignment survives.
- `counterparty.version` counts committed changes of the portal-owned fields. Writers that change them go through
  `CounterpartyVersionService.bump` in the same transaction (owner reassignment, team add/remove, the admin
  `upsertCounterparty`); `counterparty-writers.test.ts` fails when a new writer of the row is not classified. A bump
  publishes `CounterpartyVersionedEvent(erpId, version)` after commit.
- `erp-integration` registers the counterparty and the trading point in one entity registry
  (`versioned-entities.ts`): event, table, key, topic, encoder. One listener, one reconciler, one recovery path serve
  both. Outbound type `counterparty.changed` -> topic `mivend.counterparty.commands.v1`, key = ERP id, plain protobuf
  `CounterpartyCommand` (`oneof command { counterparty_snapshot }`).
- Managers: `manager_id` = owner, `manager_ids` = owner plus other team members as ERP user ids. An administrator
  without an ERP user link is skipped and listed by `counterpartiesWithUnlinkedManagers`. Roles stay portal-only.
  `ReassignCounterpartyManager` and the scope rules (#366) are unchanged. Clearing the portal value is the separate
  `RemoveCounterpartyManager` operation (`docs/bulk-operations.md`): the stream may then fill the column from the ERP again.
- Drift (`ManageErpIntegration`): `counterpartiesDifferingFromErp`, `counterpartiesNotConfirmedByErp`,
  `counterpartiesWithUnlinkedManagers`.
- `notification_phone` is in the contract but mivend stores no such column, so it is never sent.
- Not covered by a bump yet: manual contact channels (no editing exists before #332); add the bump with that editor.
- Snapshot consistency: the record, team, ERP links and contacts are four separate reads under the outbound lock, not
  the `counterparty:<erpId>` lock the portal writers use. A write between the reads can send newer team data labelled
  with the older version; the newer version's event follows and is not deduplicated, so the ERP converges.

Contracts follow the same model: `docs/contract-ownership.md`.

## Partner population dry run (#473)

`partnerPopulationPreview` reports what building partners from existing counterparties would produce; it writes nothing.
It needs the whole-company partner scope and the whole-company counterparty scope; anything narrower is refused.
Components join by the ERP head reference and by a shared tax id (digits only, 10 or 12 long, not a repeated digit).
Counterparties deleted in the ERP are still rows here and count as input; linked ones are counted, not read.

Reason codes are informational, every component is written later: `head-missing` (the head is not among the unlinked
counterparties, including a head that already belongs to a partner), `head-other-tax-id`, `tax-id-placeholder` (an
obvious placeholder or malformed id: treated as empty, never joins), `same-tax-id-other-registration`, `oversized`.
The access test has no fixture role with a whole-company partner scope and a narrower counterparty scope; the
partner integration test covers that case.
