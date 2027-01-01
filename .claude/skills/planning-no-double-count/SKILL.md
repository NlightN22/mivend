---
name: planning-no-double-count
description: Use before building, changing or auditing any territory membership, plan composition, fact attribution, roll-up, KPI aggregation or partner count in mivend. Owner rule 2027-01-01 - a partner has exactly one current primary territory for the whole company (any sales segment); plan and fact are never counted twice.
---

# No double count in planning

Decision 2027-01-01 (#555, ADR-003 "Decision update", ADR-007 invariant): a partner has exactly ONE current primary territory for the whole company, whatever the sales segment. Facts are read by the members of a territory, so two primary territories double turnover, weight, gross profit and partner counts above the heads and the company. Product territories keep their own range rules; auxiliary participants get no double financial credit. Code names such as `channelId` stay; people say "sales segment".

## The eight places to check

1. Membership write paths: every path that adds or moves a partner (manual, bulk, import, sync, transfer) closes the old primary interval first.
2. Uniqueness: a database unique index on one open primary interval per partner, plus a named service refusal with a readable error (never a raw constraint message).
3. Concurrency: the write takes a lock inside a transaction and reads under it (`docs/concurrency.md`); two racing writers cannot both succeed.
4. Fact readers: facts are read by the member set of a territory at the business date, never by a segment-specific list; one fact reaches one primary territory.
5. Roll-up: sums over the hierarchy add each partner once; a parent is never summed together with its children.
6. Counts: distinct partner counts are valid company-wide again because of the invariant; the owner decision for per-segment counts stands until he changes it. Do not sum counts across segments or levels without distinct.
7. Plan creation: the composition is frozen by the plan's composition policy; a later membership change does not rewrite an approved edition.
8. Revisions and transfers mid-period: dated [from,to) intervals; before the date the old territory, after it the new one, each fact once; quota redistribution is a separate decision.

## Audit checklist (each item pass/fail with evidence: file:line or test name)

- [ ] No write path can leave two open primary intervals for a partner.
- [ ] Unique index exists and a migration cleans or refuses existing duplicates.
- [ ] Service refusal has a named error and a test.
- [ ] Lock plus read-under-lock in the membership write.
- [ ] Readers and roll-ups were checked for a partner present twice (defensive test data).
- [ ] Counts use distinct and the documented scope.
- [ ] Plan composition freeze is unchanged by a transfer.
- [ ] No reference to the legacy counterparty `territory_member` remains.

## Test patterns

- Two partners racing: concurrent writers moving the same partner into two primary territories; exactly one succeeds.
- Moved mid-period: a partner transferred on day N is counted once per date, old territory before N, new from N; totals equal the company total.
- Dual-segment data refused: a second primary membership of the same partner in another segment is refused with the named error.
- Roll-up equals the sum of distinct partners: head and company totals match the sum over partners.

## Where to read more

`docs/architecture/spm/adr-003-territories.md` (Decision update 2027-01-01), `adr-007-facts-attribution.md`, `adr-004-planning.md`, issue #555, skill `planning-kpi-levels`.
