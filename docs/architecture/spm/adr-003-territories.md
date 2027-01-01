# ADR-003: Territories and responsibility

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Decision

One territory mechanism with two kinds of members and an independent product scope. Geography is not the territory of responsibility.

| Kind | Members | Product scope |
|---|---|---|
| Primary commercial | Partners | Remainder of the general assortment |
| Product commercial | Partners | Selected brands, categories, SKUs |
| General coverage | Sites | Remainder of the general assortment |
| Product coverage | Sites | Selected products |

One account owner per partner, inherited from the primary commercial territory; an individual dated assignment takes priority. Do not store conflicting independent copies of the effective owner. An assignment targets a unique staff position, not a job title; a vacancy keeps the area of responsibility and the head sees the execution gap. Sales owner and coverage owner are independent of the account owner. Auxiliary roles do not duplicate financial results.

## Mandatory overlap matrix

| Overlap of current assignments within one model | Allowed |
|---|---|
| One partner, one product, one market type/channel, two primary sales owners | No (superseded 2027-01-01: see Decision update) |
| One partner, non-overlapping products, different sales owners | Yes (product territories only; the primary territory stays one per partner) |
| One partner, two primary territories, whatever the sales segment | No (2027-01-01) |
| One site, one product, one market type/channel, two coverage owners | No |
| One site, non-overlapping products, different coverage owners | Yes |
| A partner in a commercial territory, its site in a coverage territory | Yes |
| General scope and a dedicated product scope of the same kind | Yes, only after subtracting the dedicated scope from the general one |
| Two equal-priority dedicated sets with shared SKUs | No |
| One partner, two effective account owners | No |
| Primary and auxiliary participants | Yes, without double financial credit |
| The same scope in non-overlapping periods | Yes |

Market type and channel are considered when included in the model key; a missing restriction means all allowed values, not the absence of a conflict. Hierarchical territory aggregates are not additional assignments.

## Logical entities

- territory_model, territory_model_version: type and version of the structure, responsibility resolution rules.
- territory: stable identifier, name, hierarchy within a model version.
- territory_scope: restrictions of geography, channel, segment, product scope.
- territory_partner_membership and territory_site_membership: typed links and exceptions; not a universal entity_type/entity_id row without referential integrity.
- product_scope, product_scope_version: categories, brands, SKUs, inclusions/exclusions.
- sales_assignment: territory, position, role, scope, valid_from/to, basis, rules version.
- partner_owner_assignment: the partner's separate primary assignment.

Territory composition is derived from rules and explicitly assigned members; materialized projections are allowed for reading and checks. Do not keep two independent sources of truth. Distinguish direct assignments from automatically computed ones.

## Overlap resolution

Within one model and role the assignment is unambiguous for the combination partner/site x atomic product scope x period (a site keeps the channel axis; for a partner the segment axis was dropped on 2027-01-01, see Decision update). Overlaps of parent categories are checked after expanding product sets, not only by comparing ids. The primary scope "all products" means the remainder after dedicated brands. Explicit inclusion and exclusion have defined semantics. A conflict of equal-priority assignments blocks publishing the version. Gaps are recorded as unassigned, not hidden. Checks run transactionally under concurrent changes, use [from,to) intervals, database constraints where applicable and a service check for complex sets.

Do not materialize the Cartesian product of all partners and SKUs without need. Product scope versions fix the meaning of an assignment on a date. Provide base coverage control, an exceptions report and simulation of a new version before publishing.

## Example: a federal chain

One partner, one account owner, three counterparties, 42 sites: 12 in region-a, 25 in region-b, 5 in region-c. Local managers are responsible for sites, a dedicated brand manager for specific products. A sale of brand-a may be credited to the dedicated brand manager, while the relationship with the chain is led by the primary owner. A local site belongs to the coverage plan of its territory. Partner revenue includes all operations of all the chain's counterparties without double counting.

## Acceptance

Check conflicts on concurrent publishing, a category overlapping a brand, the remainder of the general assortment when the SKU set changes, a transfer in mid-month, a vacant position, a direct exclusion from inheritance. Provide manual, automatic and combined composition rules, preview, explicit inclusions/exclusions. One directory and one interface for all four scenarios.

## Decision update 2027-01-01

Owner decision: territories are partner-centric. A partner has exactly one current primary territory for the whole company, whatever the sales segment (the former "sales channel"; code names such as `channelId` stay).

- Superseded: the matrix row "one partner, one product, one market type/channel, two primary sales owners: No" and the overlap-resolution key "partner x channel x product x period". Different primary owners per segment for one partner are no longer allowed; the key for a partner is partner x atomic product scope x period, and the primary commercial scope has one territory per partner and date.
- Why: facts are read by the members of a territory. A partner in two primary territories is counted in both, which doubles turnover, weight, gross profit and partner counts above the heads and the company. Plan and fact are never counted twice across segments. The company plan therefore has one figure for the count of active partners, planned and shown like turnover; its fact is the sum of the primary territory counts (decided 2027-01-01, replacing the per-segment rule).
- Unchanged: product territories keep their own range rules (non-overlapping product sets, remainder after dedicated scopes); a partner may be in one primary and several product territories. Auxiliary participants stay without double financial credit. Site coverage territories are not affected.
- The legacy counterparty table `territory_member` is removed (separate work, #555); the partner membership is the only source.
- Transfers: a partner moves by closing the current interval and opening a new one in [from,to) form; a write that leaves two open primary intervals is refused by the service and by a unique index. History and plan editions follow ADR-007 and ADR-004 unchanged.

## Decision update 2027-01-01: one open primary territory per partner (#555)

A partner holds at most one open primary territory membership across all sales segments. The partners that held one in both segments are resolved by a reviewed, additive, idempotent data step (`resolveDualSegmentPrimaryTerritories`, superadmin only) that ends with the unique partial index `IDX_partner_territory_member_open_partner` on `(partnerId) WHERE validTo IS NULL AND kind = 'primary'`.

Owner rule, chat of 2027-01-01 (original, Russian):

> Территория того сегмента, где ответственная территория совпадает с ответственным партнёром. Да. Если не совпадает, то я бы смотрел по контрагентам и ответственным за них. И туда засовывал, в ту территорию. По большему обороту, наверное, в первую очередь. Ну и ещё есть логика такая, в какой группе находится (B2B/B2C + город, например «B2C <city>») и соответственно сегмент из этого тоже можно определить. Но если уж совсем ничего не нашли, значит пихай в B2C, если пересечения есть.

English translation: keep the territory of the segment whose responsible person equals the partner's responsible person. If they do not match, look at the partner's counterparties and whoever is responsible for them, and put the partner into that territory, by larger turnover first. There is also the counterparty group (B2B/B2C plus a city, for example "B2C <city>"), from which the segment can be read. If nothing at all is found, put the partner into B2C, when the memberships overlap.

Owner decision on ties, chat of 2027-01-01 (original, Russian):

> Ну если одинаково, переходи к следующему правилу.

English translation: if the turnover is the same, go on to the next rule.

Rules, applied in this order; the first that names exactly one of the two territories decides (the rule number is stored):

1. The territory whose open assignee (`territory_assignee`, on the run date) is the partner's explicit owner (`partner_owner_assignment`, position resolved to its administrator). The owner derived from the territory itself is not used: it would always agree with one of the two.
2. The managers of the partner's open counterparties, ranked by net sales over the last 12 complete calendar months before the run date (UTC; the analytics sales turnover, per counterparty, read in chunks of 500 through `SalesClientTotalsService.netByCounterparty`). Counterparties are ranked in the currency of the largest single counterparty amount; currencies are never added; counterparties with equal amounts (counterparties without sales all tie at zero) form one tier. The tiers are walked from the largest down; a counterparty points to a territory when its manager (`assignedManagerId`, else the administrator with that ERP id) is the assignee of exactly one of the two. The first tier in which any counterparty points somewhere decides when they all point to the same territory; when they point to different territories the tie is not broken by any ordering and the partner falls to rule 3 (then 4). The report rows are ordered by partner id only.
3. The counterparty group name (`counterparty_group_erp.name`, else the label): a name containing B2B (or B2C) as a word gives that segment; the segment of the majority of the partner's counterparties decides; a tie or no recognisable name falls through.
4. The B2C territory. The segments are the sales channels named B2B and B2C (matched by name, ignoring case; the names are arguments of the service).

A partner whose two territories are not one B2B and one B2C territory, and who no rule settled, stays `unresolved`. A partner with more than two open primaries or with a membership starting on or after the run date is `refused`; both are reported and left untouched, and then the index is not created.

Closing date: the loser membership gets `validTo` = the run date (today, UTC like `CURRENT_DATE`). Nothing is deleted. The kept membership already exists and stays open, so the intervals do not overlap and every date has one primary territory (ADR-007): the days before the run date keep reading the loser territory through its dated interval (as-was unchanged), the run date and later read the kept one. ADR-007 (one territory per date) holds from the run date: the loser keeps `[validFrom, run date)`, so past dates still show two primaries in the member table, and frozen plan editions and every reader of past dates are unchanged. No approved territory plan existed on prod at decision time (2027-01-01). Product territory rows are untouched. Each closing is a journaled update of the membership (`PartnerTerritoryMember`), and one row per partner goes to `partner_primary_territory_resolution` (partner, kept, closed, rule, degraded flag, run id, run date, administrator who ran it, open primaries before 2 and after 1).

The legacy counterparty table `territory_member` and the cutover backfill, parity and conflict tools are removed (migration `1791902000000`, owner decision 2027-01-01); membership exists only as `partner_territory_member`.

Safety:

- `dryRun: true` writes nothing (no resolution row, no journal, no index) and returns the whole report with totals per rule and a `confirmationToken` = SHA-256 of the ordered report. `dryRun: false` recomputes the report and refuses unless the token matches, so it cannot run on data the owner did not see.
- A failing analytics call sends the partners that need turnover to rule 3 and marks them `degraded`; a real run refuses while any partner is degraded unless `allowDegraded` is passed.
- Per batch of 100 partners: one transaction, partner locks, then the channel locks, then the open memberships are read again under the locks; a partner whose memberships no longer match the report is skipped (`changedSinceReport`).
- Idempotent and resumable: a partner with one open primary is not a candidate, so a re-run after a crash changes nothing. The final transaction locks the table against writers, counts partners with two open primaries, and only at zero runs `CREATE UNIQUE INDEX IF NOT EXISTS` and then drops the old `(partner, channel)` index.

Audit query (read-only, also run by the service for the before and after counts); the first number must be 0 after the run:

```sql
SELECT count(*) FROM (SELECT 1 FROM partner_territory_member
  WHERE "validTo" IS NULL AND kind = 'primary' GROUP BY "partnerId" HAVING count(*) > 1) d;
```
