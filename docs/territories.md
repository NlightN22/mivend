# Sales territories (#433)

A territory is the unit a sales plan is set on (`docs/sales-planning.md`); a person is only its current assignee.
Stage 1 is the model, the rules and the admin API; the portal section, transfer requests and the plan integration
come later. Plugin: `packages/plugins/territories`.

## Model

- **Territory**: `uuid`, `name` (not unique; people never type or see a code, the territory is identified by its `uuid`), `departmentErpId`, `channelId` (sales channel), `status` (`active`, `inactive`). The
  channel is picked from the directory at creation and never changes afterwards.
- **Sales channel**: `uuid`, `name` (unique ignoring case), `active`. The directory lives in System settings (right
  `ManageSalesChannels`); a channel is never deleted, only deactivated. A deactivated channel stays on its territories
  and cannot be chosen for a new one (the channel row is locked while a territory is created, so the two cannot race).
- **Territory member**: `uuid`, territory, `counterpartyId`, `channelId` (copied from the territory, immutable),
  `validFrom`, `validTo` (null = open).
- **Territory assignee**: `uuid`, territory, `administratorId` (the manager), `validFrom`, `validTo` (null = open).
- The counterparty is an ERP master and has no `uuid`; the member row points at its primary key, the manager at the
  administrator's primary key. Nothing leaves mivend yet, so no contract carries them.

## Date semantics

- A record is valid on `[validFrom, validTo)`: `validTo` is the first day it is no longer valid. Dates are whole days (`date`).
- Records stay open until closed. Add a member = open a record; close = set `validTo`; transfer = close the old record
  and open the new one from the same date (no gap, no overlap). Nothing happens at the end of a period.
- `validTo` must be after `validFrom`. A counterparty may not have two records of one channel that overlap in time;
  a record that is closed with a future `validTo` still blocks a new one that starts before it.
- Invariants in the database: one open member per counterparty per channel (partial unique index on `validTo IS NULL`);
  one open assignee per territory; one record per counterparty, channel and start date. Overlap of closed ranges is
  checked by the service under the lock.
- A counterparty is in exactly one current territory per channel. An active counterparty can only be moved (transfer);
  `closeTerritoryMembers` is refused for it and allowed only for a counterparty the source marks inactive (closed).
- New client: a counterparty that is new or newly active has no territory yet. That is an exception state, not a pool:
  the query `counterpartiesWithoutTerritory(channelId)` lists active counterparties with no current member record in the
  channel, inside the caller's counterparty scope. A later stage notifies the head from it; nothing is notified in stage 1.
- Closed client: when the source marks a counterparty inactive its record is closed with `closeTerritoryMembers`.

## Rules added by the audit

- Adding members looks counterparties up through the caller's counterparty visibility; an invisible id answers exactly like an unknown one.
- Inactive counterparties cannot be added (they are only closed). Until the transfer stage exists an active member cannot be removed, so a move needs that stage.
- The current assignee, the manager scope and the `assigneeId` filter use the date predicate `validFrom <= today AND (validTo IS NULL OR today < validTo)`.
- `setTerritoryAssignee` accepts only administrators whose department is the territory department or one below it.

## Concurrency

Every write takes the advisory lock `territory-channel:<channelId>` (adding members, which must see the counterparties of
the whole channel) or `territory:<id>` (assignee) inside a transaction and reads under it
(`docs/concurrency.md`, rules a and g). Two locks in one operation are taken in alphabetical order.
A concurrent-writer test on real Postgres adds one counterparty to two territories at once: one succeeds, one fails
with a clear error.

## Plan interaction (stage after this one)

The manager line of a plan is the territory assignee on the date, the customer lines are the territory members; the
composition is stored in the plan snapshot at creation or revision. An approved plan never changes: a counterparty
added later shows as "outside the plan" in the fact until the next revision. The manager of a counterparty is derived
from its territory; the initial fill comes from the current assignments.

## Access

Rights `ReadTerritories`, `EditTerritories` and `ManageSalesChannels` (general director and superadmin, release 1.1.70; the directory is company-wide, so it is not tied to the department scope; `ReadTerritories` reads it for the pickers), scope resource `territory`: a head (`department`) sees and changes the
territories of the own department and the departments below it, a manager (`own`) sees the territories the manager
currently serves and changes none, the general director (`all`) everything. A territory out of scope answers as missing.

## Transfers

A transfer request (human number, from and to territory, counterparties, reason, effective date, approval id) goes
through the external approvals service as type `territory.transfer` (`docs/external-approvals.md`); that type is not
built yet. The receiving head accepts; a rejection ends the request. Debtors may be transferred, the debt stays with the
counterparty. No local sign-off step exists.

## Journal

Every entity above is journaled by the change journal subscriber (`docs/change-journal.md`): who, what, before, after,
when. The territory card reads it by `entityType` and `entityId`. Linking an entry to a transfer request is added with
the request.

## Admin API

Queries `salesChannels` (directory, optional `activeOnly`), `territories` (list, shared list filter engine; filter `channelId`, sort `channelName`), `territory`, `territoryMembers`, `counterpartiesWithoutTerritory`; mutations `createSalesChannel`, `renameSalesChannel`, `setSalesChannelActive` (names are checked under the lock `sales-channel-names`), `createTerritory(channelId)`,
`addTerritoryMembers`, `closeTerritoryMembers`, `setTerritoryAssignee`. Lists are paginated on the server.

## Fill by filters and settings

`previewTerritoryFill` takes the standard counterparty conditions (inside the caller's counterparty scope, active only)
and answers the counts plus a page of the matches, marking those already in a territory of the channel. The confirm
`fillTerritoryFromFilters` repeats the same query under the channel lock and refuses when the addable count differs
from the previewed one; it adds through the member add path. The create flow opens the fill dialog on the new territory.

Two GlobalSettings fields (Vendure admin; the manager portal has no numeric system-setting editor yet):
`territoryUnassignedGraceDays` (default 7) and `territoryUnassignedEscalationDays` (default 7, the period after the
grace period before the general director is notified).

## Coverage and control

Page "Coverage and control" (`/territories/coverage`, menu for holders of `EditTerritories`): `territoryCoverage` gives
one card per department and channel (active counterparties, with and without a current territory) and
`counterpartiesWithoutTerritory(channelId, options)` the list with `daysWithout`. Both read inside the department scope
of `ReadTerritories` (counterparty `departmentId` in the caller's subtree; all for the general director; nothing for a
manager), not the counterparty visibility scope. `daysWithout` counts from the day the counterparty's last record in
the channel ended, or from its creation. The list uses the shared list filter engine (`name`, `departmentErpId`,
`daysWithout`).

## Escalation

The scheduled task `territory-escalation` (hourly) notifies about active counterparties with no current record in an
active channel for at least `territoryUnassignedGraceDays`: level 1 goes to the administrators holding the
`department-head` role in the counterparty's department, level 2 (after a further `territoryUnassignedEscalationDays`)
to the `general-director` role. A counterparty with no one to tell is left unrecorded and retried on the next pass.
Idempotency: the ledger `territory_escalation` has one row per counterparty, channel, level and episode (the day the
counterparty was last covered, or created), written with insert-or-ignore; a counterparty that loses its territory again
starts a new episode. Each page of candidates is read, recorded and notified under the lock
`territory-escalation:<channelId>` in one transaction, so a failed notification leaves no ledger row. Notices are one
per recipient, level and department (a digest), not one per counterparty.

## Known follow-ups

- Release grants for the new rights use release 1.1.70.
