# Partner territory members (#471, P3.1)

`partner_territory_member` is the stored territory membership: `uuid`, `partnerId`, `territoryId`, `channelId` and `kind`
(copied from the territory), `validFrom`, `validTo` with `[from, to)` rules, foreign keys to partner, territory and channel.
One open primary member per partner across all segments, that is all channels (partial unique index `IDX_partner_territory_member_open_partner`, #555); a product member only once per partner and territory.
The legacy counterparty table `territory_member` and the cutover backfill, parity and conflict tools are gone (#555).

- **Writer**: `PartnerTerritoryMemberService` (`add`, `close`; the GraphQL mutations arrived with the write switch below). It takes
  the `territory-channel:<id>` advisory lock and reads the members under it; `close` ends a
  running member today and withdraws one that starts today.
- **Reads** (`ReadTerritories`): `territoryPartnerMembers(territoryId)` and `partnerTerritoryMembers(partnerId)` return only
  members of territories the caller sees (an invisible territory answers as missing); the partner number and name are
  shown only to a caller whose partner scope covers the partner (`asOf` and `includeClosed` as for counterparty members).


## Derived counterparty view

- **Derived view**: `derivedMembershipSql(dayParam?)` (`partner-territory/derived-membership-sql.ts`) is the one shared
  SQL fragment. A counterparty belongs to a territory while a `partner_counterparty` link and a `partner_territory_member`
  of the same partner overlap; rows carry `counterpartyId`, `partnerId`, `territoryId`, `channelId`, `kind` and the
  intersected `[validFrom, validTo)` (null = open). Touching periods share no day. With a day placeholder only rows valid on
  that day come back. Nothing is stored or materialized. Index `IDX_partner_counterparty_start`
  (`counterpartyId`, `validFrom`) serves the join.
- **Lock order** for the member writers and the structure writers: the `partner-unlink:<id>` locks of the partners involved in
  one `lockAggregates` statement (hash order, the same for every taker), then the `partner-link:<counterparty>` locks, then
  the `territory-channel:<id>` locks (a separate statement). The structure service, the add, close, fill and
  transfer decision all take them like this, so no two of them wait on each other in a cycle.

## Read switch (#471, P3.2 package B)

Package B and the write switch (package C1) ship in one release, and that is the state in the code: the readers derive from
the partner tables and every writer writes them. A territory edit is visible at once. The readers of the counterparty view use `derivedMembershipSql`
(exported from the territories index). The code has no flag.

- **Switched readers**: the territory member list and member counts, the coverage cards, the "without territory" list and feed
  (per partner, #513), the composition a plan freezes, the fading base, the product
  coverage, the range-change summaries, the product-transfer customer preview, the plan coverage, the count-fact members, the
  range rows, the customer totals, and the plan-review facts. The rows of
  the member list are derived: `id` is `<partner member id>:<counterparty id>:<start>` and `uuid` is the partner member's and is shared by all counterparties of that partner, so it is not a row identity.
- **Also switched in C1**: the commercial slices "territory" and "channel" of a counterparty (`commercial-scope`, which now
  depends on the territories plugin for the fragment), the fill candidate filter, the close and transfer planning and the
  product slice refresh.
- **Still counterparty-keyed**: `territory_counterparty_product` with its readers (the violations, the uncovered control, the
  pair limit), built from the derived view; package C2 re-keys it to the partner.
## Write switch, members (#471, P3.2 package C1)

`PartnerTerritoryMemberService` is the only writer of territory membership; `TerritoryMemberService` and the stored
counterparty write path are gone (no flag). The table `territory_member` was dropped (#555).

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
- Test seam: fixtures drive the real writers through a mirror partner per counterparty (`mirrorPartnerOf`).
  `seedPartnerMember` seeds a member of a mirror partner.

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
  of partners; the "without territory" list lists partners (#513).
- **Partner card**: the overview shows the territories that hold the partner (`partnerTerritoryMembers`, only territories the caller sees).

## Package D follow-ups

- A counterparty moved to a partner with no member in a channel falls out of that territory from the move day. The structure
  result does not say so yet: carry it in the `movePartnerCounterparty` result and warn in the portal before confirm.
- A partner made inactive by the population sync keeps its members until a person closes or merges it (decided: accepted).
