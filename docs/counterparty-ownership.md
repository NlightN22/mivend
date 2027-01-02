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

`partnerPopulationPreview(groupErpId, ...)` reports what building partners from existing counterparties would produce; it writes nothing.
The input is the counterparties of the chosen group and all its subgroups (the owner picks the group when running) that
have a valid tax id; the others are not turned into partners, only counted as `withoutValidTaxId` (with a bounded sample).
`alreadyLinked` counts linked counterparties of the same subtree.
`counterpartiesWithoutTaxId(filter, take, skip)` (`ReadPartners`, read-only, at most 50 rows a page) lists what the population
skips so the tax id is fixed in the ERP, not here: the same rule as the population (`taxIdDefect`, SQL twin `partner-tax-id-sql.ts`),
inside the caller's counterparty scope, with the reason `EMPTY`, `WRONG_LENGTH` or `REPEATED_DIGIT`. A group is the counterparty
filter's group operator on the name (the whole subtree); no group filter lists every group.
It needs the whole-company partner scope and the whole-company counterparty scope; anything narrower is refused.
Components join by the ERP head reference and by a shared tax id (digits only, 10 or 12 long, not a repeated digit).
Counterparties deleted in the ERP are still rows here and count as input; linked ones are counted, not read.

Reason codes are informational, every component is written later: `head-missing` (the head is not among the unlinked
counterparties, including a head that already belongs to a partner), `head-other-tax-id`, `same-tax-id-other-registration`, `oversized`.
Children whose head is outside the chosen group or has no valid tax id are reported `head-missing` and form their own
partners. An unknown or deleted group is refused (`PARTNER_POPULATION_GROUP_UNKNOWN`), never read as an empty set.
The access test has no fixture role with a whole-company partner scope and a narrower counterparty scope; the
partner integration test covers that case.

### Apply and rollback (#473)

`applyPartnerPopulation(groupErpId, sizeLimit, maxComponents, confirmPartners)` is an admin mutation (`ManagePartnerStructure`, the
same whole-company scopes); nothing runs it automatically. It recomputes the components with the preview's reader and
algorithm and is refused unless `confirmPartners` equals the preview's `partnersToCreate` (all components, tooLarge ones included), so a preview read earlier
cannot be applied to changed data; it also refuses when there is nothing to create. It then writes the first
`maxComponents` components in ascending component key (smallest counterparty id), one transaction each, and returns
`written`, `counterpartiesLinked`, `skipped`, `remaining`, `tooLarge` and `withoutValidTaxId` (skipped, never created). The preview also returns `tooLarge`
(components above 1000 counterparties that apply never writes) and `writable` (`partnersToCreate` minus `tooLarge`), so the
owner reads how many partners will be written and how many stay for manual work; `confirmPartners` stays `partnersToCreate`.

Each component creates the partner and open links for all its counterparties (valid from today) and one
`partner_structure_log` row (`populate`, reason `population`). Name, status and responsible manager come from the
component; `reviewReason` is `oversized` only for oversized components, the other reasons stay informational. The
transaction takes `partner-link:<counterpartyId>` for every member, then re-checks that none got linked; if one did
(a concurrent apply or a manual link) the component is skipped and counted, never half written.

Reruns are safe: linked counterparties are not read, so a rerun creates nothing for them. After a partial run the
remaining components are recomputed (a head that is now linked reports `head-missing`, a member that is already linked
leaves the component), so read the preview again and pass its new count as `confirmPartners` for the next batch.
A head that points to an already-linked counterparty is reported `head-missing`; ERP-deleted counterparties count as input.

`rollbackPartnerPopulation(maxPartners)` closes the links of populated partners and marks them `inactive` with review
reason `population-rolled-back`, writing a `populate-rollback` log row (a same-day link is deleted, an older one gets
`validTo` today). It touches only a partner nothing changed since: no later log row mentions it, it was not edited,
not retired, and its links are exactly the logged counterparties, all open. Anything else is kept and counted as
`touched`; a partner changed between the selection and its lock is counted as `skipped`. Rolled-back counterparties are
free to be populated again.

Cap: every member takes one advisory lock in the component's transaction, and each lock uses a shared lock-table slot,
so a component above the structure cap (1000 counterparties, the same constant as the structure operations) is never
written. Apply reports it in `tooLarge` on every call (it is not part of `written`, `skipped` or `remaining`, so a run
passes it and reruns do not loop on it); it stays for manual structure work. Components above `sizeLimit` but within the
cap are written with review reason `oversized`. Rollback skips a populated partner holding more than the cap links and
counts it in `tooLarge`.

Rollback changes the partner row with `repo.update`, so the change journal gets nothing: the `populate-rollback`
structure log row is the audit. The migration `down` deletes every `populate` and `populate-rollback` log row, which
destroys those audit rows.

A call with 2000 components can outlast the proxy read timeout; the server keeps what it wrote, each component is its own
transaction, and the call is safe to rerun. Read the preview again and pass its fresh `partnersToCreate` as
`confirmPartners` each time.

The structure log looks partner names up in one bounded query of at most 200 distinct ids; a page with more distinct partners shows the plain id for the rest. The partner counterparty search escapes `%` and `_` so they match literally.

### Continuous creation (#471)

`PartnerEnsureService.ensurePartnerForCounterparty(ctx, counterpartyId)` (exported by the partners plugin; `ensureBatch` takes at most 200 ids) applies the population's component rule to one counterparty. It returns the open partner if there is one; refuses (`not-eligible`: outside the configured group subtree, no valid tax id, group not configured, unknown id); else follows the partners already found in its component (head and same normalized tax id, transitively, at most 1000 members): none creates a partner with every unlinked member, one joins it, several change nothing but set review reason `sync-conflict` on those partners (`review`, never merged). Counterparties with no valid tax id or outside the group never get a partner. The group is picked by name on the manager portal page Partner sync (query `partnerSyncSettings`, mutation `setPartnerSyncSettings`; a group means its whole subtree; no group means off) and the spacing is set on the same page (default 15, 5 to 1440 minutes). The two Global Settings custom fields behind it (`partnerSyncGroupErpId`, `partnerSyncIntervalMinutes`) are `internal`, so no API client can read or type them; the mutation validates the group against the live mirror under an advisory lock and is the only writer. The `partner-sync` scheduled task ticks every 5 minutes, ensures unlinked group counterparties in id order (at most 5000 scanned and 500 written per run) and leaves one `populate-sync` log row (reason `sync-run`) for a run that wrote or flagged anything. Ensure also logs `populate-sync` rows, which population rollback counts as later changes, so it keeps those partners. A partner is never created without a responsible manager: the component's manager is the most frequent assigned manager of its members, and when no member has one, or it is outside the caller's partner scope (the job acts for the whole company), nothing is created and the result is `not-eligible` with reason `no-manager`. Joining an existing partner needs no manager. The counterparties stay unlinked, there is exactly one `populate-sync` row with reason `sync-no-manager` per ownerless component (it carries the component's counterparty ids and is refreshed in place, never appended, under the component's link locks), the scan skips those counterparties for one day and retries afterwards, so a manager assigned in the portal or the ERP stream makes the partner appear on the first run after that day passes (up to one day of delay after the owner is set); the run result counts them as `skippedNoManager`. The page, the query and the mutation need the `ManagePartnerStructure` right, and turning the group on in production needs the owner's explicit word, like the population apply. Counterparties flagged `sync-conflict` (while a partner still carries it) `too-large` ones (for a day, logged as `sync-too-large`) and `no-manager` ones (for a day, until the row is refreshed) are skipped by the scan so they cannot starve the rest. The normalized tax id has an expression index (`IDX_counterparty_inn_digits_all`) used by the component query.

**Inactive counterparties leave their partner.** When the ERP stream leaves a counterparty with `isActive = false`, `CounterpartyStreamStateService` calls `CounterpartyDeactivationPort` inside the stream transaction (under the `counterparty:<erpId>` lock); the partners plugin handler (`PartnerInactiveLinksService`) takes `partner-unlink:<id>`, then `partner-link:<counterpartyId>`, re-reads, and closes the open link through `PartnerLinkService.closeOpen` (ends today, the past periods stay; a link that began today is removed, as for every closure) with one `close-inactive` structure log row (no actor; reason `counterparty-inactive`). Repeats are no-ops, a failure fails the event so it is retried. Already inactive counterparties are swept once by the mutation `closeInactiveCounterpartyLinks(dryRun, afterCounterpartyId)` (ManagePartnerStructure, whole-company scope, at most 50 batches of 200, reason `counterparty-inactive-sweep`, run with `dryRun: true` first). Effects: the partner stays even with no open counterparty (never deleted, status is not rewritten); its credit figures, agreements and rebate agreements stay on the partner; partner commitment parts of the counterparty become "not counted" at once (the tree derives it from open links) and a commitment in effect may show a gap; rebate turnover and commitment facts keep counting the counterparty's sales for the days it belonged. Sync, ensure and population ignore inactive counterparties (reason `inactive`, not a component member), so a reactivated counterparty is not restored by this rule: the sync picks it up again by its normal rules when it is in the synced group with a valid tax id and unlinked, or a person links it. The on-behalf order picker asks `partnerCounterparties(activeOnly: true)`; starting an acting session for an inactive counterparty is refused with code `ACTING_COUNTERPARTY_INACTIVE` (shown translated in the manager portal). An order already placed is never touched, ERP-imported orders do not go through this path.

**A partner left with no open link** is evaluated by the same hook (and by the mutation `sweepEmptyPartners(dryRun, afterPartnerId)`, ManagePartnerStructure, whole-company scope, batches of 200, decisions `deactivated | task | hasLink | skipped`) through `PartnerEmptyPort`, implemented in the approvals plugin under the partner's `partner-unlink:<id>` lock. Nothing attached (no live rebate agreement or program participation, no effective commitment, no open order or unpaid proforma invoice of its counterparties, past or present, no portal user, no non-zero balance, no open rebate settlement, no open territory assignment): status `inactive`, one `retire-empty` log row, idempotent; a later link to an active counterparty reactivates it (`reactivate-linked` log row, only for a partner that `retire-empty` deactivated). Something attached: one Work action task `partner.no-counterparties` (contract 6.35.0) in `external_partner_empty_task`: business key the partner uuid, revision the sweep date as `YYYYMMDD` (a later sweep with changed facts raises it and updates the open task, equal facts send nothing), no assignee and no department (Work finds the head of `responsibleManager`, the partner owner's ERP id; none, no task), after completion a new key `<uuid>:<YYYYMMDD>`. A link, a deactivation or nothing attached any more ends an open task by the source (`closed: true`). The person's action (`closed`, `moved-to-another-partner`, `counterparty-restored`) is only recorded as the resolution, then the check is re-run without opening a task: the partner is deactivated only when nothing is attached. Sales plans are not part of the attached check; partner terms (discounts, marketing) and the credit limit are covered by the agreement, commitment and balance items, and a pending approval by the open order or settlement it belongs to.

### Initial credit figures (#471)

A partner created by the sync (inside the creation transaction) or by hand starts with its credit figures computed from its contracts; the rule and the one-time backfill of partners that have both figures empty (`initPartnerCredit(dryRun)`, `ManagePartnerStructure`, at most 50 batches of 200 per call, `hasMore` says to call again, one `credit-init` log row per batch) are in `docs/architecture/spm/adr-008-credit.md`. This is the single system write besides the credit-change approval (`partner.credit-change`, `docs/external-approvals.md`). Population apply itself writes no figures: those partners are filled by the backfill. A partner filled by the backfill counts as changed for population rollback (the log row), so it is no longer rolled back. The limit is a snapshot of the contract limits at that moment and is never refreshed afterwards, by design. A largest main-contract term above 180 days is written as 180, because ERP terms above it are placeholders, fixed by hand later; the partner term can then be below a counterparty term above 180, and the cap check only judges a request that raises the counterparty term. A partner whose contracts carry no limit, or that has no active contract (a prepayment partner in the business sense), stays without figures and no zero is written; an empty figure means no credit at an order (prepayment, same as zero) and no cap in the cap check. The partner limit is the sum of its counterparties' credit pools, where a pool is the sum of the active contracts' limits not controlled individually (`poolOf`, the same definition the cap logic uses). A partner that already has a `credit-init` log row is never initialised again, even if its figures are cleared later. Known traits: creation leaves one `credit-init` row per created partner; a partner whose figures cannot be computed or that has more than 100 active contracts keeps empty figures and is met again by every backfill run.

### Manual creation (#471)

The main path is the automatic sync; `createPartner` is the manual one (the three-step wizard on the manager portal: Counterparty, Sites, Confirm). It needs `EditPartners` or the narrow `CreatePartner` (a holder of `CreatePartner` alone becomes the responsible manager; a chosen manager in the input is ignored). A partner is never created empty: the required details are the counterparty with a valid tax id (the partner's first link), a name (defaults to the counterparty name) and the responsible manager. A subordinate's client is accepted whatever its branch (docs/access-control.md). It refuses: a counterparty outside the caller's scope or not writable, a counterparty that already has a partner (`PARTNER_COUNTERPARTY_ALREADY_LINKED`), a counterparty without a valid tax id (`PARTNER_COUNTERPARTY_TAX_ID_INVALID`, the same `taxIdDefect` rule as the population, with the defect in the error extensions; no tax id is ever invented), a missing responsible manager (`PARTNER_RESPONSIBLE_REQUIRED`, enforced by `createManual` for the mutation only; the sync and the population write their own rows and keep their rules) and a manager outside the caller's team. Optional `siteIds` link existing sites in the same transaction as the partner and its first counterparty (at most 100, each site must be visible to the caller and its counterparty writable); sites of the first counterparty are derived and need no link row, and any failure rolls the partner back. The partner is new, so only the counterparty link lock is taken. "A partner has at least one site" is not enforced yet, so a partner may be created without a site; its card overview shows the "no sites" note. The wizard reads `partnerCandidates` (tax id verdict and the partner that already holds a counterparty) and `counterpartySites`; counterparties and sites are never created there.


## Sites (#472, slices A and B)

The site is the trading point, extended in place; table, stream and ERP mapping keep the legacy name. Portal-owned columns
on `trading_point` (the ERP stream never writes them): `number` (7-digit, from `mivend_number_seq_site`, assigned by
`TradingPointNumberSubscriber` on insert and backfilled by the migration, unique, nullable only for rows inserted outside
the ORM), `addressSource` (`erp` | `geocoded` | `manual` | `legal`, a CHECK like the partner status; existing customer-added
points are `manual`), `locationConfirmed` (default false) and `lastCheckedAt`. The `uuid` was already there. There is no
field-owner table for trading points yet; the stream upsert simply never touches these columns.

Links: `partner_site` (partner, site, `validFrom`/`validTo`, one open link per pair, closed links are history; a site serves
0..N partners) and `counterparty_site` (extra counterparties of a site). `trading_point.counterpartyId` stays the primary
owner and the only one scope rules read; `counterparty_site` is not read or written by any service yet. A site without a
counterparty is not possible yet: `counterpartyId` is NOT NULL and every scope rule goes through the owner, so it needs a
partner-based scope rule first.

A partner's sites are derived, never copied (slice B): `partnerSites` returns the sites whose owner counterparty has an open
`partner_counterparty` link to the partner, united with the sites that have an open `partner_site` link, one row per site,
paged and counted in one SQL query. Each row carries `origin` (`counterparty` or `direct`; a site that is both reads
`counterparty`) and `directlyLinked`. Nothing is backfilled or kept in sync: a counterparty that joins, moves or leaves, and a
new point from the ERP, change the list at once. `partner_site` holds only extra sites: `linkPartnerSite` refuses a site the
partner already has through its counterparty and `unlinkPartnerSite` refuses a site held only that way (both
`PARTNER_SITE_DERIVED`); a direct link made before the owner counterparty joined stays and can still be removed.
`siteSearch(term, excludePartnerId)` leaves the partner's sites out of the link picker. The derived read scans
`trading_point` by owner: there is no index on `trading_point.counterpartyId` yet.

`linkPartnerSite` / `unlinkPartnerSite` (`EditPartners`, partner write scope; the site's owner counterparty must be visible
and writable, otherwise the site answers as missing) take the partner lock and a pair lock. `partnerSites` and `siteDefects`
(`ReadPartners`) read through the counterparties the caller sees, at most 200 rows a page; a defect is no address or no usable
coordinates and is listed, never hidden. "A partner has at least one site" is enforced later, with the migration of trading
points; unlinking the last site is allowed now.

Merge (`mergePartners`) closes the source's open site links and opens them on the target in the same transaction, skipping a
pair the target already holds; the moved site ids (first 50) are appended to the structure log reason. Every site writer takes
the partner lock first, so the partner locks merge already holds exclude concurrent site link and unlink; there are no extra
pair locks inside merge. A site over the 1000 cap is refused like counterparties. `unlinkPartnerSite` on a retired partner is
refused (`PARTNER_RETIRED`). Moving, splitting or merging counterparties needs nothing for derived sites: they follow the
counterparty. Only the direct links are moved by merge, and a moved direct link may land on a site the target also derives.

Site number authority: the number is not part of the trading point event payload and the code does not replicate it, so a
site upserted on a branch from a hub event gets a number from the branch's own sequence. Until replication is built the hub
is meant to be the authority, but nothing enforces it: the same site can carry different numbers on hub and branch, and two
different sites can share a number across instances. Treat the number as unique per instance only.

## Partner data defect worklists (#471)

The manager portal entry "Partner data defects" (`/partners/defects`, `ReadPartners`) shows read-only worklists as tabs,
each with its count: partners without a manager, portal users without a partner, and the counterparties without a valid tax id
(`counterpartiesWithoutTaxId`, above); the tab of counterparties without a branch is described in `docs/access-control.md` (#124). The old tax id page address redirects to the third tab. Nothing is written or blocked.

`partnersWithoutManager(filter, take, skip)` (`ReadPartners`) lists live partners (not retired) with status `active` whose
responsible manager is empty (null or blank; `isUnmanaged`, SQL twin `PARTNER_WITHOUT_MANAGER_SQL`), filtered by the
shared partner list filter, at most 50 rows a page, ordered by name. Scope: the whole-company partner scope sees every one. A
narrower scope never matches a partner with no owner (the owner is the scope key), so it sees an unmanaged partner when at
least one of its open counterparty links points at a counterparty the caller can see (`unmanagedInScope`); a caller with
no administrator, or a partner whose links are all hidden, closed or absent, sees nothing. `counterpartyCount` counts only the
visible open counterparties. Today the partner card and edits still follow the owner-based scope, so a head with a limited
scope sees the row but opens the card only with the whole-company partner scope; widening card access is a separate decision.

`portalUsersWithoutPartner(filter, take, skip)` (`ReadPartners` and `ManageCounterpartyPortalAccess`) lists active portal
logins (not deactivated) of counterparties without a current partner: no open link to a partner that is not retired, the rule
of the portal partner gate (`lacksCurrentPartner`, SQL twin `COUNTERPARTY_WITHOUT_PARTNER_SQL`). It reads through the
counterparties the caller sees, takes the counterparty filter, at most 50 rows a page, and each row links to the counterparty card.
These logins are grandfathered: they keep working, and the worklist is how they get a partner.

`similarNamePartners(filter, take, skip)` (`ReadPartners`, the fifth tab "Partners with similar names") is a hint list for staff: it
lists live active partners whose normalised name is shared with at least one other such partner, one row per partner, ordered by
the shared name so a group is contiguous, at most 50 rows a page. The key is `similarNameKey` (SQL twin `similarNameKeySql`, kept
equal by an integration test on a table of names): lowercase, every non-letter and non-digit becomes a space, the legal-form
words (`LEGAL_FORM_TOKENS`: ooo, ao, zao, pao, oao, ip, llc, ltd, inc and the Cyrillic forms) are dropped, the remaining words are
sorted; a name that normalises to nothing never forms a group. Adding a legal form to the stop-list is a code change; the key is computed in the query, so a stored key is the step if the partner count grows much beyond a few thousand. Retired and inactive partners are out, and the group is counted
only over the partners in the caller's partner scope (owner and reporting subtree), before any filter. Rows carry the group size,
the manager, the visible open counterparties with their tax ids (read through the caller's counterparty visibility, no extra
right) and the ERP group names; filters are the shared list filter engine (name, manager, tax id, group size, ERP group). The key
is computed per request in SQL over the partner table (no stored column, so nothing to backfill). A name match is not proof: different
tax ids are separate legal entities of one client or a duplicate, and staff decide; nothing is merged or hidden here.

`contractDefects(options)` and `contractDefectRules` (`ReadCounterparty`, #553) list the live contracts (active, not finished) that
break a rule of the registry in `contract-defect-rules.ts`, one row per contract with all its rule codes, inside the counterparty
visibility scope of the contracts tab (`applyCounterpartyVisibilityScope`, with the reporting team), at most 50 rows a page. Filters go
through the shared list filter engine: `rule` (in/notIn, an unknown code is refused), `organizationId`, `managerId` and a `validTo` range
(open ends allowed, a contract without a term never matches a range); sort by term end or number. The registry is also the filter
options source, the client translates the label by code. Rules: `no-term` (valid to empty: the ERP does not send valid from, so a missing start is not a defect; a contract with an end date but no start never triggers it), `expired-still-live` (valid to
before the business day), `close-blocked` (closing left blockers), `no-scan` (customer contract without a scan), `scan-unconfirmed` (a scan
exists, none confirmed), `no-organization`, `unknown-organization` (not in the organization requisites),
`brand-without-manufacturer` (brand-dedicated type without a manufacturer). Ending soon is not a rule: it is the term-range filter.
The scan predicates are the counterparty plugin's own fragments, not copies. An empty currency is not a rule: the ERP does not send it for most contracts (it is required only on portal create).

The manager portal shows it as the tab "Contracts with defects" of the defects page: route name `partner-defects`, path
`/partners/defects`, query `tab=contracts`. The list state lives under the prefix `cd`: `cdfilters` (builder conditions
`column:operator:value;...`, columns `number`, `rule`, `organization`, `termEnd`, `manager`), `cdsortField` (`termEnd` or `number`),
`cdsortDir` (`ASC`/`DESC`), `cdpage`, `cdpageSize`. A term range preset is
`/partners/defects?tab=contracts&cdfilters=termEnd:between:2027-01-01,2027-03-31` (`before:DATE` and `after:DATE` also work).

Group and manager columns (all four tabs): each row shows the counterparty's current (direct) ERP group name, not a top-level
ancestor; a partner row shows the distinct direct names of its visible open counterparties (at most 5), a site row the group
of its owner counterparty. Every tab filters by group through the shared list filter engine with the subtree rule (a group
means the group and all subgroups): `counterpartyName` takes `inGroup`/`notInGroup` on `partnersWithoutManager` and
`siteDefects`, `shortName` on the counterparty filters; for a partner the group matches when any visible open counterparty
is in it, so `notInGroup` drops a partner that has one. A group of a counterparty the caller cannot see never matches and is
never named. `partnersWithoutManager` also returns `erpManagers`: the ERP user ids the stream carries for the visible open
counterparties (`managerErpId`, the mirror's `managerId` and `managerIds`), distinct, at most 10, named by the linked
administrator, else the ERP user name, else the stored id, so staff see the candidates before assigning the owner on the
partner card (nothing is assigned here). Names come from the data, never a hardcoded list.

Follow-up, not built: make the responsible manager mandatory on the server once `partnersWithoutManager` is empty in every
environment; before that, a server-side requirement would reject partners that exist today.
