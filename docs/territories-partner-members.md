# Partner territory members (#471, P3.1)

`partner_territory_member` is the stored territory membership: `uuid`, `partnerId`, `territoryId`, `channelId` and `kind`
(copied from the territory), `validFrom`, `validTo` with `[from, to)` rules, foreign keys to partner, territory and channel.
One open primary member per partner and channel (partial unique index); a product member only once per partner and territory.
Since the write switch (P3.2 C1) it is the only table anything writes; `territory_member` (counterparty-keyed) is frozen
read-only history and no live reader or writer touches it.

- **Writer**: `PartnerTerritoryMemberService` (`add`, `close`; the GraphQL mutations arrived with the write switch below). It takes
  the `territory-channel:<id>` advisory lock and reads the members under it; `close` ends a
  running member today and withdraws one that starts today.
- **Backfill**: `backfillPartnerTerritoryMembers(dryRun)` (`EditTerritories`, whole-company territory and partner scope)
  derives members from the open counterparty members (`validTo` null) of the counterparties linked to a live partner by the
  `partner_counterparty` link valid on the run day. A member starts on the run day (a scheduled future start is kept).
  Batches of at most 200 partners and at most 50000 counterparty rows (the first partner of a batch always stays), at most 50 batches per call (`hasMore`); every batch locks `partner-unlink:<partner>` and all channel
  locks first, reads after, commits on its own and writes one `partner_territory_backfill_log` row (actor, day, partners,
  member count). A rerun writes nothing that exists (`alreadyPresent`). A dry run writes nothing.
- **Conflicts** (owner decision: no partner is left with a territory conflict): when the open primary members of a
  partner's counterparties sit in different territories of one channel, the backfill resolves it. Per partner and
  channel the territory of the FIRST counterparty wins: the earliest `partner_counterparty.validFrom` of the live
  link, then the lowest counterparty id, among the counterparties that have an open primary member in that channel
  (`resolveMembers`, one pure function). The partner gets that one member; product members never conflict (one per
  partner and territory). The old counterparty members are not touched: the other counterparties stay where they are
  in the old model and follow the partner after the read switch (accepted consequence). The result reports
  `resolvedConflictPartners` and a bounded sample `resolvedConflicts { partnerId, channelId, chosenTerritoryId,
  movedCounterpartyCount }`; the dry run and the real run report the same numbers, a rerun reports the same
  resolution again while the old tables still differ. Partners without a link valid today are counted in `withoutOpenLink`.
- **Differences** (`partnerTerritoryConflicts`, whole-company territory and partner scope, read-only): per partner and
  channel, the partner member territory and the other territories that still hold counterparties of the partner with
  their counterparty counts: exactly the counterparties that change territory at the read switch. It is empty before
  the first backfill.
- **Cutover gate (the numeric rule; the release steps live only in the section "Read switch")**: after the backfill, on
  the same day, `territoryCutoverParity` summed over its channels must show `otherTerritory` equal to the sum of
  `counterpartyCount` over the `territories` of every item of `partnerTerritoryConflicts` (read the whole list, it is
  paged), which equals the sum of `movedCounterpartyCount` over all resolved partners. `resolvedConflicts` of the backfill
  result is a sample of 5, not the list, and `resolvedConflictPartners` is only the partner count. `kindDiffers` and
  `partnerHasNoTerritory` must be 0; `noPartner` is the only other allowed difference. `derivedOnly` must equal
  `otherTerritory` plus the product spread: every moved counterparty has its derived twin in the chosen territory, and a
  partner product member also covers the partner's other counterparties (pairs with `kind` product and reason
  `not-in-stored` in the parity sample; the owner reads them). Any other number blocks the release. Pinned by
  `partner-territory-gate.int.test.ts`.
- **Reads** (`ReadTerritories`): `territoryPartnerMembers(territoryId)` and `partnerTerritoryMembers(partnerId)` return only
  members of territories the caller sees (an invisible territory answers as missing); the partner number and name are
  shown only to a caller whose partner scope covers the partner (`asOf` and `includeClosed` as for counterparty members).


## Derived counterparty view and parity (#471, P3.2 package A)

Read-side foundation of the cutover; no reader uses it yet and no write changes.

- **Derived view**: `derivedMembershipSql(dayParam?)` (`partner-territory/derived-membership-sql.ts`) is the one shared
  SQL fragment. A counterparty belongs to a territory while a `partner_counterparty` link and a `partner_territory_member`
  of the same partner overlap; rows carry `counterpartyId`, `partnerId`, `territoryId`, `channelId`, `kind` and the
  intersected `[validFrom, validTo)` (null = open). Touching periods share no day. With a day placeholder only rows valid on
  that day come back. Nothing is stored or materialized. Index `IDX_partner_counterparty_start`
  (`counterpartyId`, `validFrom`) serves the join.
- **Unassigned reasons**: a counterparty with no link on the day is `no-partner`; a linked partner without a member in the
  channel is `partner-has-no-territory`; a linked partner sitting in another territory than the stored member is
  `partner-in-other-territory`; the same counterparty and territory held on both sides with a different kind is
  `kind-differs` on both rows (counted in `kindDiffers`, not in the other counters); a derived member without a stored twin is `not-in-stored` (`territory-parity-rules.ts`).
- **Parity**: `territoryCutoverParity(asOf, take)` (`ReadTerritories`, whole-company territory and partner scope, like
  `partnerTerritoryConflicts`) compares the frozen `territory_member` rows valid on the day (default today) with the derived
  rows per channel, keyed by counterparty, channel, territory and kind. It returns counts per channel (`stored`, `derived`,
  `matching`, `noPartner`, `partnerHasNoTerritory`, `otherTerritory`, `kindDiffers`, `derivedOnly`) and a sample of differences
  (`take` clamped like the other lists, the counterparty ERP id and the reason). Read-only; a fixed number of statements
  whatever the number of differences. Before the write step the difference must equal the no-partner list; after the release the stored side no longer moves, so a
  difference then shows a change made since the switch and is read as such.
- **Lock order** for the member writers and the structure writers: the `partner-unlink:<id>` locks of the partners involved in
  one `lockAggregates` statement (hash order, the same for every taker), then the `partner-link:<counterparty>` locks, then
  the `territory-channel:<id>` locks (a separate statement). The backfill, the structure service, the add, close, fill and
  transfer decision all take them like this, so no two of them wait on each other in a cycle.

## Read switch (#471, P3.2 package B)

Package B and the write switch (package C1) ship in one release, and that is the state in the code: the readers derive from
the partner tables and every writer writes them. **Nothing writes `territory_member` any more**, so a territory edit is
visible at once; the stored table is read-only history. The readers of the counterparty view use `derivedMembershipSql`
(exported from the territories index). The code has no flag.

- **Switched readers**: the territory member list and member counts, the coverage cards, the "without territory" list and feed
  (with `reason`: `no-partner` or `partner-has-no-territory`), the composition a plan freezes, the fading base, the product
  coverage, the range-change summaries, the product-transfer customer preview, the plan coverage, the count-fact members, the
  range rows, the customer totals, and the plan-review facts. The rows of
  the member list are derived: `id` is `<partner member id>:<counterparty id>:<start>` and `uuid` is the partner member's and is shared by all counterparties of that partner, so it is not a row identity.
- **Also switched in C1**: the commercial slices "territory" and "channel" of a counterparty (`commercial-scope`, which now
  depends on the territories plugin for the fragment), the fill candidate filter, the close and transfer planning and the
  product slice refresh.
- **Still counterparty-keyed**: `territory_counterparty_product` with its readers (the violations, the uncovered control, the
  pair limit), built from the derived view; package C2 re-keys it to the partner.
- **Release gate** (every step is an owner decision or a read-only check, in this order):
  1. Dry run of `backfillPartnerTerritoryMembers`; show the owner the numbers (partners and members to write, `alreadyPresent`,
     `withoutOpenLink`, `conflictPartners`, which must be 0).
  2. The owner's word for the write step.
  3. Run the backfill in batches until `hasMore` is false.
  4. `territoryCutoverParity`: the only differences left are counterparties without a partner (`noPartner`); any
     `otherTerritory`, `kindDiffers`, `derivedOnly` or `partnerHasNoTerritory` blocks the release.
  5. Rerun the backfill and the parity right before the release (the old code still writes `territory_member` until it is
     replaced; the backfill is idempotent), and repeat the parity check after the new code starts. After the release nothing
     writes the stored table, so the second run only confirms the `noPartner` list is unchanged.
  6. After the backfill, on the prod copy, run `EXPLAIN (ANALYZE)` of the `OPEN_MEMBER_SQL` check (the coverage list) and of the
     without-territory feed query, and read the plans and timings (release and owner step; the derived join is unmeasured at
     prod size).
  Counterparties without a partner leave their territory at the switch and show as `no-partner` in the "without territory" list.

## Write switch, members (#471, P3.2 package C1)

`PartnerTerritoryMemberService` is the only writer of territory membership; `TerritoryMemberService` and the stored
counterparty write path are gone (no flag). `territory_member` stays as read-only history.

- **Entry points take partner ids**: `addTerritoryPartners` and `closeTerritoryPartners` (the old `addTerritoryMembers` and
  `closeTerritoryMembers` are removed), `createTerritoryTransferRequest(partnerIds)`, and the fill, which matches counterparties
  by the standard filters and fills their partners (`items` carry the partner `number`, a partner counts once). A partner must
  be inside the caller's partner scope (write), live (`active`, not merged away) and not taken in the channel.
- **Close rule**: a primary member of a partner with an active counterparty on an open link can only be moved, not closed (the
  old "active counterparty" rule); a product member always closes.
- **Transfers** snapshot `partners` (id, uuid, number, name; number and name only inside the reader's partner scope) and the
  counterparties behind them as information, rebuilt at submit; the approval payload is unchanged. The move compares the
  counterparties behind the partners with that list and fails the request with `TRANSFER_COUNTERPARTIES_CHANGED` when they differ. A request that has no
  partners (made before the switch) is refused at submit and fails on a decision with `TRANSFER_LEGACY_KEY`: the owner applies
  or cancels open requests before the release.
- **Structure writers** run inside the partners plugin transaction through `PartnerMembershipPort` (registered by the
  territories plugin): after the links move, **merge** moves the source members the target lacks to the target from today and
  ends the source ones, refusing two different primary territories of one channel (the owner resolves first); **split** copies
  the current source members to the new partner. A **move** of one counterparty writes nothing: it follows the link, and falls
  out of the territory when the target partner has no member in the channel. Lock order: the partner locks (see the lock order above),
  then the locks of the channels the source has members in (hash order; none for a source without members), then the rows are
  read again under them. A partner turned inactive by the population sync
  keeps its members until a person closes or merges them.
- **Member writers take the partner locks too**: add, close, the fill, a transfer decision and the structure writers all take
  `partner-unlink:<id>` (hash order, one statement) before the channel lock. A member added to a partner that a merge or split
  is changing therefore waits for it and then sees the partner retired, or the structure change waits for the add and moves
  it: no member is left behind on a retired partner. The fill reads its partners once without a lock to know whose locks to
  take (at most `FILL_CEILING`, 2000, so one transaction holds a bounded number of advisory locks) and refuses with
  `fillSetChanged` when the set read under the locks has a partner it did not lock.
- **Product slices** (`territory_counterparty_product`) are still counterparty keyed in this package; they are built from the
  derived fragment and rebuilt for every counterparty ever linked to the changed partners. Package C2 re-keys them to the partner.
- Test seam: fixtures drive the real writers through a mirror partner per counterparty (`mirrorPartnerOf`); the stored-table
  mirror trigger is opt-in and only for suites that seed stored history.

## Package D, manager UI (#471, P3.2)

The members tab of the territory card lists **partners**: name (link to the partner card), number, kind, from, until and
the number of counterparties behind the partner, which opens a dialog with the first 20 by name (ERP code, tax ID).

- **Read**: `territoryPartnerMembers` returns `TerritoryPartnerRow` (`counterpartyCount`, `counterparties`, at most 20 per row,
  a fixed number of statements per page). The counterparties are those linked to the partner during the member period
  (the same day rule as the member list: on the day, not ended, or all with closed). A partner outside the caller's partner
  scope shows no name, number or counterparties, only the count, and is not found by any search term.
- **Search** (`options.search`): partner name or number, or the name, ERP id or tax ID of a counterparty linked to the partner.
- **Add**: a partner picker (active partners the caller may list, by name, number or tax ID); the dialog says that a
  counterparty without a partner cannot be added and links to the partners. Fill by filters adds the partners of the
  matching counterparties; its preview counts partners. The transfer dialog, the transfers list and the coverage views speak
  of partners; the "without territory" list shows the reason (no partner, or its partner has no territory in the channel).
- **Partner card**: the overview shows the territories that hold the partner (`partnerTerritoryMembers`, only territories the caller sees).

## Package D follow-ups

- A counterparty moved to a partner with no member in a channel falls out of that territory from the move day. The structure
  result does not say so yet: carry it in the `movePartnerCounterparty` result and warn in the portal before confirm.
- A partner made inactive by the population sync keeps its members until a person closes or merges it (decided: accepted).
