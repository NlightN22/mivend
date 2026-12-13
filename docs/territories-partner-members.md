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

