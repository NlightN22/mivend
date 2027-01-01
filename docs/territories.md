> Target architecture: `docs/architecture/spm/`. This document describes the current implementation until the migration slices land;
> where they differ, the architecture set wins for new work.

# Sales territories (#433)

A territory is the unit a sales plan is set on (`docs/sales-planning.md`); a person is only its current assignee.
The model, the rules, the admin API, the portal section, the plan integration and the transfer requests are done. Plugin: `packages/plugins/territories`.

## Scope of the built model and the concept

Built: the **primary** territory: a partner is in exactly one current primary territory across all segments (its counterparties follow it), with start and end
dates on members and assignees, and the "without territory" control. Built on the server (#446, slice 1): the **product
(overlay)** territory, a second type with product rules and a materialized range, whose members may repeat a counterparty
if the product sets do not overlap; slice 2 adds the product coverage violations, their detection run, the notification and
the product coverage KPIs; slice 3 is the portal, slice 4 the plans (frozen composition, effective dates, product range
transfers, range gains). The concept, the hard cuts (department x segment x counterparty x product x period),
the model, the limits and the API are in `docs/territories-product.md`. The rule "one open member per counterparty per
segment" is the primary-territory rule (`partner_territory_member.kind = 'primary'`); product members do not count in it, in the
"without territory" control, in the coverage cards or in counterparty transfers (a product territory transfers parts of
its range instead, "Product range transfers"). Partner-keyed membership (additive, #471): `docs/territories-partner-members.md`.

## Model

- **Territory**: `uuid`, `type` (`primary` default, or `product`; set at creation, never changed), `name` (not unique; people never type or see a code, the territory is identified by its `uuid`), `departmentErpId`, `channelId` (sales segment), `status` (`active`, `inactive`). The
  segment is picked from the directory at creation and never changes afterwards.
- **Sales segment**: `uuid`, `name` (unique ignoring case), `active`. The directory lives in System settings (right
  `ManageSalesChannels`); a segment is never deleted, only deactivated. A deactivated segment stays on its territories
  and cannot be chosen for a new one (the segment row is locked while a territory is created, so the two cannot race).
- **Head**: `headAdministratorId` on the territory itself (an administrator id, journaled like every other column); it is listed, filterable (`headId`) and shown on the card.
- **Territory member**: `uuid`, territory, `counterpartyId`, `channelId` (copied from the territory, immutable),
  `validFrom`, `validTo` (null = open), `kind` (copied from the territory type).
- **Territory assignee**: `uuid`, territory, `administratorId` (the manager), `validFrom`, `validTo` (null = open).
- The counterparty is an ERP master and has no `uuid`; the member row points at its primary key, the manager at the
  administrator's primary key. Nothing leaves mivend yet, so no contract carries them.

## Date semantics

- A record is valid on `[validFrom, validTo)`: `validTo` is the first day it is no longer valid. Dates are whole days (`date`).
- Records stay open until closed. Add a member = open a record; close = set `validTo`; transfer = close the old record
  and open the new one from the same date (no gap, no overlap). Nothing happens at the end of a period.
- `validTo` must be after `validFrom`. A partner may not have two primary records that overlap in time, whatever the segment;
  a record that is closed with a future `validTo` still blocks a new one that starts before it.
- Invariants in the database: one open primary member per partner across all segments (partial unique index `IDX_partner_territory_member_open_partner` on `validTo IS NULL AND kind = 'primary'`);
  one open assignee per territory; one record per partner, territory and start date. Overlap of closed ranges is
  checked by the service under the lock.
- A partner is in exactly one current primary territory across all segments. An active counterparty can only be moved (transfer);
  `closeTerritoryPartners` is refused for it and allowed only for a counterparty the source marks inactive (closed).
- New client: a counterparty that is new or newly active has no territory yet. That is an exception state, not a pool:
  the query `partnersWithoutTerritory(channelId)` lists controlled partners with no current member record in the
  segment, inside the owner team scope of the caller. A later stage notifies the head from it; nothing is notified in stage 1.
- Closed client: when the source marks a counterparty inactive its record is closed with `closeTerritoryPartners`.

## Effective dates

Territories are always in force; only plans have periods (owner, 2026-12-05, replacing the 12-04 next-plan-period rule).
Every territory change counts from today, nobody picks a day and nothing is backdated: memberships and ranges keep their
history, so earlier days stay with the former holder. `EffectiveDateService` is the one place that gives the day.

| Change | Starts |
| --- | --- |
| Member add, fill or close (both types); closing an inactive customer; assignee change; product range rules; applying a range gain | today |
| Transfer of customers or of a product range | the day of the decision (today when no approval is needed) |
| Controlled product ranges of a segment | the chosen day, unchanged |

- A product change that would give one customer a product in two product territories on one day is refused and names the
  other territory; a fill skips and lists those customers.
- A membership that started today and is closed or moved today is removed: a same-day correction, it covered no earlier day.
- A request carries the day it was made until the decision, then the day the move really happened. A request stored with a
  later day under the old rule moves on the day of its approval.
- Records already applied for a later day stay valid. "Current" is `validFrom <= today < validTo`; the member list shows
  every record that has not ended (the scheduled ones marked), a membership with a scheduled end or start cannot be moved
  before it, and a territory with any of them cannot be closed. A range rule closed before it started is hidden.
- The coverage views count a customer with a running or scheduled primary record as covered.
- Plans do not follow by themselves: approved amounts and frozen compositions stay; a primary plan fact counts each
  partner (its counterparties by the link) on its member days and on the unheld days before them (`docs/sales-planning.md`, "Fact by membership days").

## Rules added by the audit

- Adding members looks counterparties up through the caller's counterparty visibility; an invisible id answers exactly like an unknown one.
- Inactive counterparties cannot be added (they are only closed). An active member leaves a territory only through a transfer request.
- The current assignee, the manager scope and the `assigneeId` filter use the date predicate `validFrom <= today AND (validTo IS NULL OR today < validTo)`.
- `setTerritoryAssignee` accepts only administrators of the caller's team: the caller and everybody below in the reporting hierarchy (`docs/access-control.md`), whatever the department.
- The assignee must hold the right `BeTerritoryAssignee` (default roles: manager, department head; delivered by a release grant). The query
  `territoryAssigneeCandidates` (needs `EditTerritories`) lists exactly those administrators of the caller's team; creating a territory
  or changing the assignee with anyone else is refused. A head may be his own assignee.
- A head is accepted from the same team (no assignee right needed); the head pickers use `territoryHeadCandidates` (needs `EditTerritories`).
- Refusals the portal explains carry stable codes (`territory-errors.ts`): not in the team, unknown department, inactive segment, cannot be assignee.
- Person names come with the records (`headName`, `currentAssigneeName`, `administratorName`, `receivingHeadName`): whoever may see the territory sees who it refers to, whatever the branch. The list filters offer `territoryFilterPeople` (`ReadTerritories`): the heads and current assignees of the visible territories only.

## Concurrency

Every write takes the advisory lock `territory-channel:<channelId>` (adding members, which must see the counterparties of
the whole segment) or `territory:<id>` (assignee) inside a transaction and reads under it
(`docs/concurrency.md`, rules a and g). Two locks in one operation are taken in alphabetical order.
A concurrent-writer test on real Postgres adds one counterparty to two territories at once: one succeeds, one fails
with a clear error.

## Plan interaction

The department head creates the territories and the plan of each territory. A territory has a head (`headAdministratorId`, required, the creator by default, changed
with `setTerritoryHead` under `EditTerritories`, inside the caller's team like the assignee): the head owns and authors the plans of the territory and is
the head line of every plan. The plan tree is department, head, manager (the assignee), partners (the members). The fact is counted by the territory members (the counterparties of the partners by their dated link, `docs/sales-planning.md`, "Partner lines"),
and the assignee's turnover outside the members is shown separately.

One plan is one territory (`docs/sales-planning.md`, "Territory plans"): the department and the segment come from the territory, the head line is the
territory head, the manager line is the assignee on the period start, the partner lines are the members on that date (partner uuids), and the composition is stored in the plan snapshot. An approved plan never
changes; a revision re-takes the composition on the later of the period start and today (`docs/sales-planning.md`, "Frozen composition"). A plan without an assignee on the date has no manager line and carries a warning. A counterparty
added later shows on the coverage pages as outside the approved plan ("Outside the approved plan") until a revision. The manager of a counterparty is derived from its
territory; the initial fill comes from the current assignments. The plan reads the composition (the partner uuids of the members) through `TerritoryCompositionService`, which takes
`territory-channel:<channelId>` then `territory:<id>` (alphabetical order) so the members and the assignee come from one consistent state.

## Access

Rights `ReadTerritories`, `EditTerritories` and `ManageSalesChannels` (general director and superadmin, release 1.1.70; the directory is company-wide, so it is not tied to the department scope; `ReadTerritories` reads it for the pickers), scope resource `territory`: a head (`department` in the role scope) sees the territories led or served by the own team (the head and everybody below in the reporting hierarchy, at any depth, whatever the department) and changes the ones the team leads, a manager (`own`) sees the territories the manager
currently serves and changes none, the general director (`all`) everything. A territory out of scope answers as missing.

## Transfers

A transfer request moves counterparties of one territory to another territory of the same segment. It has a `uuid`, a
human number (numeric, own sequence), the source and target territory, a snapshot of the counterparties (ERP id and name,
at most 500), a reason, an effective date, a status and, when it went to the approvals service, the approval id.
Statuses: `draft`, `submitted`, `approved`, `rejected`, `returned`, `cancelled`, `failed`. Debtors may be transferred:
the debt stays with the counterparty.

- **Rights and scope.** `EditTerritories`; the author must be able to change the source territory (department scope); the
  target may be any active territory of the segment, whatever its department (the picker `territoryTransferTargets(channelId)` lists name, department and head only, searchable by name, needs `EditTerritories`). Both territories must be active and in one segment; every counterparty must be an
  active counterparty and a current member of the source.
- **Approval.** Every request goes to the approvals service as type `territory.transfer` (`docs/external-approvals.md`,
  "Territory transfer approvals"), also when one head leads both territories or the author heads the receiving one: who
  decides, and whether it is automatic (initiator is the approver), is the service's business and its result is
  authoritative. The receiving head is the head of the target territory; both ERP user ids must exist.
- **The move.** Under the segment lock (`territory-channel:<channelId>`, the same key as adding members) the open record in the source is
  closed with `validTo` = the move day and a new record opens in the target from the same day (no gap, no overlap). The day is
  the day of the approval. The result of an approval is applied once per request
  (a repeat, another version or a request that is no longer submitted changes nothing); a move that cannot be applied any
  more (a counterparty left the source, has a scheduled move or became inactive meanwhile) sets the request to `failed` with the reason and moves
  nobody.
- **Approved future periods.** A move into a period whose plan is already approved is accepted and raises `plan.review`
  (`docs/external-approvals.md`, "Plan review task").
- **Withdrawing.** A draft or a submitted request is cancelled by its author; a submitted one also calls the cancel endpoint
  of the approvals service. A result that arrives afterwards changes nothing.
- **API.** `createTerritoryTransferRequest`, `submitTerritoryTransferRequest`, `cancelTerritoryTransferRequest`;
  queries `territoryTransferPreview` (the receiving head and the day) and `territoryTransferRequests(territoryId)` (as source or target).
- **Portal.** The Members tab has the action "Transfer" for the selected members (target of the same segment, reason, a
  preview of the day and the receiving head); the card has a Transfers tab with the status and the link to the approval.
  Closing an active member by hand is gone from the portal; `closeTerritoryPartners` stays for the closed counterparties of the source.

## Product range transfers

A request of kind `product` moves part of the range of one product territory to another product territory of the same
segment as one operation. Rights, scope, number, statuses, approval, withdrawal and the effective date policy are those
of a counterparty transfer; the move takes the day of the approval, never picked.

- **Selection.** A list of product filters of the shared shape (`docs/product-selection.md`); the moved products are
  those of the saved source range that any filter matches.
- **Rules on apply.** The source gets an excluding rule per filter and the target an including one, from the day, and
  both ranges and uniqueness slices are rebuilt in one transaction under the segment lock. A rule that repeats a filter
  with the opposite effect is closed instead (an including one on the source, an excluding one on the target), so a
  range can be moved back; the new rule is added only if that is not enough.
- **Exact or not at all.** Compared per product and period from the day: the source loses exactly the periods of the
  moved products and the target gains exactly those. So a range the source holds only until an end date cannot move
  (the target's new rule is open), nor can one the target excludes for a while. Blockers:
  `nothing_to_move`, `source_drift` (the saved source range differs from what its rules give, for example after an ERP
  reclassification; gains are applied first, `territories-product.md` "Range gains"), `target_excluded`, `target_extra` (the filter or a drift would give
  the target other products), `conflicts` (customers of the target hold the products in a third territory),
  `products_limit`, `pairs_limit`, `rules_limit`.
- **Approved snapshot.** The request keeps the filters and the moved product ids. Submit and approval check again; a
  blocker or a different product set sets an approved request to `failed` and writes nothing.
- **Customers.** Members are not moved. A customer of the source only falls back to the primary manager for the moved
  products; one in both moves with them; one of the target only gains them. The preview counts the three groups and
  lists the first source-only customers, marking those without a primary territory.
- **API.** `territoryProductTransferPreview`, `createTerritoryProductTransferRequest`; submit, cancel and the list are the
  common ones; `territoryTransferTargets` takes `type: "product"`.
- **Portal.** The Range tab of a product territory has "Transfer part of the range"; the Transfers tab lists the requests
  with the number of products.

## Journal

Every entity above is journaled by the change journal subscriber (`docs/change-journal.md`): who, what, before, after,
when. The territory card Journal tab reads the territory, its members and its assignees together (`territoryJournal`, newest first, paginated, searchable, needs `ReadTerritories` and `ReadChangeJournal`); the territory scope decides, and `Territory`, `PartnerTerritoryMember`, `TerritoryAssignee`, `TerritoryTransferRequest`, `TerritoryProductRule` have their scope rule in the versioning registry (a transfer is visible through its source or its target territory; the card journal gathers it too).

## Admin API

Queries `salesChannels` (directory, optional `activeOnly`), `territories` (list, shared list filter engine; filter `channelId`, sort `channelName`), `territory`, `territoryMembers` (option `search`: counterparty name, ERP id or tax number), `territoryJournal`, `partnersWithoutTerritory`; mutations `createSalesChannel`, `renameSalesChannel`, `setSalesChannelActive` (names are checked under the lock `sales-channel-names`), `createTerritory(channelId, headAdministratorId)`, `setTerritoryHead`,
`addTerritoryPartners`, `closeTerritoryPartners`, `setTerritoryAssignee`, the transfer operations above. Lists are paginated on the server.

## Fill by filters and settings

`previewTerritoryFill` (it also answers the day the members start: today) takes the standard counterparty conditions (inside the caller's counterparty scope, active
only) and answers the counts plus a page of the matches, marking those already in a territory of the segment. For a
product territory (owner, 2026-12-05) a customer whose products of the range another product territory holds on the
member period is left out of the addable set like a taken one: `conflictCount` counts them and `conflicts` lists the
first by name with the holding territory (the portal says "shown N of M" and stays open after the confirm). The skip is
part of the query, before the ceiling, so a skipped customer never takes a place in a portion. Adding by hand still
refuses the whole request and names the overlap, as it does for a taken primary customer. The
confirm `fillTerritoryFromFilters` repeats the same query under the segment lock and refuses when the addable count
differs from the previewed one; it adds through the member add path. The create flow opens the fill dialog on the new
territory. One confirm adds at most `fillCeiling` (10 000, returned by the preview), the lowest counterparty ids
first. The guard compares `expectedCount` with the whole addable set. Above the ceiling the button names the number it
adds, the dialog the number that remains, and after success it stays open with a fresh preview, so the user continues
until nothing is left. Members already added are not addable again, a later start day included (their record has no
end). The members are checked and saved in batches of 500 inside the one segment-lock transaction, so each confirm is
all or nothing; a product territory refreshes its slices once for the whole set (one range change). The limit of 500
per request stays for manual add, close and transfer. Refusals carry codes the portal translates:
`TERRITORY_FILL_SET_CHANGED`, `TERRITORY_FILL_NOTHING`, `TERRITORY_FILL_PRODUCT_REFUSED` (the pair limit of the
territory, which still refuses the whole confirm), `TERRITORY_INACTIVE`, `FORBIDDEN`. The portal sends the confirm once with a 120 s timeout; with no server
answer (timeout, 502/503/504) it asks to check the members instead of repeating. The portal nginx template gives
`/admin-api` `proxy_read_timeout 130s`; a proxy in front of it (host nginx, default 60 s) needs the same, otherwise a
long fill ends with that "no answer" text while the server still commits.

The add-customers dialog (#467) searches the customers the caller may read, narrowed by the standard manager condition
(one, several) or by `myTeam` (the caller and every subordinate at any depth, also accepted by the fill criteria), and
"Add all found" runs the same bounded fill over those criteria: the preview names the addable count and the ceiling, and
a confirm adds at most one portion. The candidate search is a query, so it lists the customers of the reporting team
across branches; the member add and the fill are mutations that opt in to the same read scope explicitly, because the
territory scope is the hierarchy. They write territory rows only, never the customer.

## Coverage and control

Which counterparties the control watches is set in System settings, Sales segments, "Watched groups" (`ManageSalesChannels`):
per active segment the owner ticks ERP counterparty groups (`counterparty.erpGroupLabel` holds the group's ERP id,
names come from the `counterparty-group` stream). A pair is stored in `territory_control` (unique `groupErpId`,
`channelId`; `setTerritoryControl` is a single-statement insert or delete, so a repeat changes nothing). No pair, no
control: no card, no list row and no Work task. A counterparty that leaves a watched group before it has a territory
leaves the control; once in a territory it stays there whatever its group.
A watched group covers all its subgroups at any depth (`counterparty_group_erp.parentId`); a partner counts once even when a parent and
a child are both watched. The picker shows each group's ancestor path and the active counterparties in the group and below.

Page "Coverage and control" (`/territory-coverage`, menu for holders of `ReadTerritories`): `territoryCoverage` gives
one card per watched group and segment and `partnersWithoutTerritory(channelId, options)` the list of partners without a
territory. The control is per partner (the commercial unit, #513), not per counterparty:

- A partner is controlled in a segment while it is active, not retired into another, and has an active counterparty (open
  `partner_counterparty` link today) in a watched group of the segment or any of its subgroups. A partner with several
  such counterparties counts once; one with none is not counted.
- Card `total` = controlled partners of the watched group and segment, `withTerritory` = those with a primary
  `partner_territory_member` that has not ended (running or scheduled), `withoutTerritory` the rest.
- Both read inside the team scope of `ReadTerritories`: the partner's derived owner (`partnerOwnerSql`, the owner
  assignment, else the assignee or head of its territory) is the caller or someone below in the reporting hierarchy; all for the
  general director; nothing for a manager and nothing for a partner with no owner under a limited scope. It is not the counterparty
  visibility scope and not the counterparty's ERP manager.
- The list row is a partner (`id`, `uuid`, `number`, `name`, `counterpartiesCount` of its active counterparties in the watched groups of the
  segment, `channelId`, `channelName`, `daysWithout`). `daysWithout` counts from the day the partner's last primary member in the
  segment ended, or from the partner's creation. A counterparty without a partner is outside the control (it cannot be added to a
  territory; the partner worklists show it). The list uses the shared list filter engine (`name` also matches the number,
  `counterpartiesCount`, `daysWithout`). With no active segment the pages say so and link to the directory.

## Head and responsible are required (#513)

A territory always has a head and a responsible person. The server refuses, with typed codes the portal translates (ru and en):
`TERRITORY_HEAD_REQUIRED` (create or `setTerritoryHead` with no head), `TERRITORY_RESPONSIBLE_REQUIRED` (create without
`assigneeAdministratorId`, `setTerritoryAssignee` with an empty id) and `TERRITORY_HEAD_NOT_ALLOWED`. The head defaults to the author;
only a holder of `AssignTerritoryHead` (general director by default, any role that holds it substitutes, superadmin has every right) may
name another head or change it. For everybody else a create takes the caller as the head and an update passes only when the head is
unchanged. A vacant staff position as the responsible (`setTerritoryPosition`) stays allowed: it is the position model's own state, listed by
`territoryVacancies`. Territories saved before the rule are not backfilled: `territoriesWithoutHeadOrResponsible(take, skip)` (data-quality
worklist, `ReadTerritories`, territory scope, read only) lists active ones with a blank head or no current assignee record, with `headMissing`
and `responsibleMissing`. Read-only count for a database check:

```sql
SELECT count(*) FILTER (WHERE btrim(coalesce(t."headAdministratorId", '')) = '') AS no_head,
       count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM territory_assignee ta WHERE ta."territoryId" = t.id
           AND ta."validFrom" <= CURRENT_DATE AND (ta."validTo" IS NULL OR ta."validTo" > CURRENT_DATE))) AS no_responsible
FROM territory t WHERE t.status = 'active';
```

## Product territories in the portal

Details and the server design: `territories-product.md`. The create form has a type choice (primary by default, product); a
product territory is told its range is set on the card, which it opens on the Range tab. The list has a Type column and a
type filter in the shared filter builder. A product territory card shows a Range tab (primary cards do not) and no Transfers
tab or transfer action. The Range tab lists the saved rules (including or excluding, a summary of the filter, the period)
and an editor: the result block (products, pairs, conflicts, limits) sits on top, then two blocks, Include and Exclude, of
collapsible rules. A rule shows only the conditions in use (group, brand, property, name part, specific products, added from a
menu) as chips with names, AND between conditions and OR between rules; the end day is set on click. A bottom bar holds the day
the change starts (today), View products (a paged list of the draft's products), Cancel and Save. The result is debounced and marked
as recalculating; Save is off while it is pending, over a limit, in conflict or a rule is incomplete. Adding members shows the server's conflict message. The page
"Product coverage" (`/territory-product-coverage`, `ReadTerritories`) is separate from "Coverage and control".

## Outside the approved plan

Both coverage pages show what the approved plans covering today do not hold, over active territories of
the page's type inside the caller's territory scope (the reporting hierarchy, any depth). Needs `ReadTerritories` and
`ReadSalesPlans`; no plan figure is returned.

- **State** of a territory: `planned` (some plan of today has an effective version), `cancelled` (none has, and a plan of today
  had an approved cancellation; a withdrawn draft does not count), else `noPlan`. Only a planned territory has "outside".
- **Customers**: current members absent from the members and customer lines of every effective version of today. A
  membership that has not started is not counted.
- **Product pairs**: today's (customer, product) slices of a product territory with no frozen row of today in those versions.
  A product without an ERP id can never be frozen and is left out. Counted set-based in Postgres; one customer's products are read on demand.
- **Without assignee**: territories with current members and no current assignee who is a live administrator.
- API: `territoryPlanCoverage`, `territoryPlanStates`, `territoryOutsidePlanCustomers` (server pages, shared list filter
  engine), `territoryOutsidePlanProducts`. No index was added: a coverage read takes all current slices of the visible
  territories, and the frozen rows are already indexed by version.

## Plan review task

A range change that takes products from a primary territory with an approved plan also sends the plan owner a Work task
`plan.review` (business key = the change uuid); it closes when a revision covers the change. See `docs/external-approvals.md`
"Plan review task" and `docs/sales-planning.md`.

## Escalation

The external Work service owns the task, the head lookup and the escalation (to the general director after its
configured delay); mivend decides who the task is for and reports the list. One Work task exists per recipient and episode
(`territory.unassigned`, business key `<recipient>:<episode>`). The recipient of a partner without a territory is the head one step above its owner (the derived account owner, by the owner's ERP id) in
the reporting hierarchy (`assignee {system: erp, id}`); with no head the owner's own id (Work walks up the chain, finally the general director); with no owner at all the top of the hierarchy (the one active root row, the general director), the owner's rule for a data error; the
department of the partner's counterparties only when the hierarchy has no single top. Work answers an unknown or inactive assignee by going up the chain, not with an error. The `external-approvals` plugin keeps the state in
`external_territory_task_episode` (episode, last revision, last acknowledged content hash, open or closed, outcome, the
outbox of the next revision):

- Sending is controlled by the notification type `territory.unassigned` (System settings, Notifications, `docs/external-approvals.md`): no enabling date, nothing is sent and no episode opens; a cleared date stops new sends without closing open tasks.
- A daily scheduled task (central only) reads, under the lock `territory-task:<recipient>`, the full list of the
  recipient's controlled partners without a current territory in their watched segments (the data of the coverage page, one item per
  partner and segment, longest wait first, at most 500 items are sent), and queues the next revision only when the content changed. The send
  runs later through the shared Work client (API key, deterministic `Idempotency-Key` per episode and revision, retry
  with backoff) with no lock held.
- An empty list is sent once to close the task; the episode is then closed on our side.
- The event `action-task.closed` (same result topic as approvals) marks the episode closed with its outcome; unknown
  tasks are ignored and a repeat changes nothing. If counterparties are still unassigned, the next daily pass opens a
  new episode (new business key).
- Work answers: `409` with a closed outcome closes the episode and opens a new one at once; `400`, `413` and other
  `4xx` stay `failed` and show in the approvals health counts; `5xx` and network errors retry.
- The task links to `/territory-coverage` on the manager portal base URL.
- Item shape (#513): an item carries the partner in the real fields `partnerUuid`, `partnerNumber` (as stored, up to 64),
  `partnerName` (the plain name, up to 200) and `counterpartiesCount` (the active counterparties of the partner in the
  controlled groups, omitted when it would be below 1), Work contract 6.38.0. The required `counterpartyId` (partner uuid)
  and `counterpartyName` (`<partner name> (<partner number>)`, the name cut so the number fits in 200) keep their
  TEMPORARY mapping until Work lets them go optional, so open tasks and the uniqueness key (`counterpartyId` + `channelId`)
  do not change. The task title ("Partners without territory") is Work's, set by the task kind. Adding the fields changes
  the content hash: the next daily pass sends the next revision of the same business key, an empty list closes it as before.

## Known follow-ups

- A partner without an owner is a data error: its task goes to the top of the hierarchy (#445).
- Release grants for the new rights use release 1.1.70.

## One primary territory per partner, the data step (#555)

The data step ran on 2027-01-01: 718 partners with two open primaries were resolved and 2899 open primary rows remain, one per partner; the entity and the database hold the unique open primary per partner, and a second primary in another segment is refused by the service (`PARTNER_ALREADY_HAS_PRIMARY_TERRITORY`). The step is the superadmin mutation `resolveDualSegmentPrimaryTerritories(input)`: run it with `dryRun: true`, read the report (totals per rule, the partners that fall to rule 4, `degraded`, `refused`, `unresolved`), then repeat with `dryRun: false` and the returned `confirmationToken`. The rules, the closing date and the safety properties are in ADR-003 "Decision update 2027-01-01". After it the index `IDX_partner_territory_member_open_partner` exists (release 1.1.254, migration `1791901000000`). The result rows are in `partner_primary_territory_resolution`.

### Runbook of the data step

- The dry-run output carries its assumptions: the segment channel names matched, the turnover window (`turnoverFrom`, `turnoverTo`), the run date, and the counts of resolved, unresolved, refused and degraded partners.
- Unresolved and refused partners are resolved by a manager by hand with the normal transfer flow; then the step is repeated from a fresh dry run. The index is created only when zero partners with two open primaries remain.
- Rule 2 never breaks a turnover tie by an identifier: counterparties with equal turnover whose managers point to different territories send the partner to rule 3, then 4; the report records that rule.
- The confirmation token covers a 12-month turnover read. A sale landing between the dry run and the real run can change rule 2 and make the token mismatch; this is fail-safe: repeat the dry run.
- The step is reversible from `partner_primary_territory_resolution`: reopen the closed memberships listed there (`validTo` = NULL); it never deletes.
- The mutation is superadmin only; a non-superadmin is refused even with a valid token.
- The legacy table drop (migration 1791902000000) ships only after the run: take a `pg_dump` first, record the counts before (`territory_member` 10490, backfill log 15, open `partner_territory_member` 3617) and after (both tables gone, open rows = 3617 minus the resolved partners).
