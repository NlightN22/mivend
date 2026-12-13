# Partner territory members (#471, P3.1)

`partner_territory_member` holds the partner-keyed membership next to the counterparty members: `uuid`, `partnerId`,
`territoryId`, `channelId` and `kind` (copied from the territory), `validFrom`, `validTo` with the same `[from, to)` rules,
foreign keys to partner, territory and channel. One open primary member per partner and channel (partial unique index, like
the counterparty one); a product member only once per partner and territory. It is additive: the counterparty member stays
the source of truth, no plan, transfer, coverage page or control reads the new table yet (the cutover is P3.2).

- **Writer**: `PartnerTerritoryMemberService` (`add`, `close`; no GraphQL mutation yet). It takes the same
  `territory-channel:<id>` advisory lock as the counterparty member service and reads the members under it; `close` ends a
  running member today and withdraws one that starts today.
- **Backfill**: `backfillPartnerTerritoryMembers(dryRun)` (`EditTerritories`, whole-company territory and partner scope)
  derives members from the open counterparty members (`validTo` null) of the counterparties linked to a live partner by the
  `partner_counterparty` link valid on the run day. A member starts on the run day (a scheduled future start is kept).
  Batches of 200 partners, at most 50 per call (`hasMore`); every batch locks `partner-unlink:<partner>` and all channel
  locks first, reads after, commits on its own and writes one `partner_territory_backfill_log` row (actor, day, partners,
  member count). A rerun writes nothing that exists (`alreadyPresent`). A dry run writes nothing.
- **Conflicts**: a partner whose counterparties sit in different primary territories of one channel gets none of its rows
  written; it is counted in `conflictPartners` (sample of ids) and listed by `partnerTerritoryConflicts` (whole-company
  territory and partner scope) for the owner to resolve before the cutover. Partners without a link valid today are counted in
  `withoutOpenLink`. Product territories never conflict.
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
  `partnerTerritoryConflicts`) compares the stored `territory_member` rows valid on the day (default today) with the derived
  rows per channel, keyed by counterparty, channel, territory and kind. It returns counts per channel (`stored`, `derived`,
  `matching`, `noPartner`, `partnerHasNoTerritory`, `otherTerritory`, `kindDiffers`, `derivedOnly`) and a sample of differences
  (`take` clamped like the other lists, the counterparty ERP id and the reason). Read-only; a fixed number of statements
  whatever the number of differences. Before the write step the difference must equal the no-partner list.
- **Lock order** for the later writers (merge, split, transfer): partner locks (`partner-unlink:<id>` ascending, then
  `partner-link:<counterparty>`) before `territory-channel:<id>` ascending; the backfill already takes them in this order.
