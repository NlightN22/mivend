# Planning and territories: gap analysis against the ADRs

Date: 2026-12-13. Status: analysis, no code changed. Sources read: ADR-003 to ADR-006, `implementation.md`, `docs/sales-planning.md`,
`docs/territories.md`, `docs/territories-product.md`, `docs/counterparty-ownership.md`, `docs/ai/PROJECT_CONTEXT.md`, and the entities of
`packages/plugins/{territories,sales-planning,partners}` and the manager portal page folders. Anything not read in code is marked
**unverified**. Out of scope: commercial terms (ADR-010) and its issues.

## 1. Summary and answer

**Question: must territory plans move from counterparties to partners, and should the planning system differ from the ADRs?**

- Yes for the key. ADR-003 makes **partners** (commercial territories) and **sites** (coverage territories) the territory members, and
  ADR-004 plans partner development per partner and brand. Today a territory member, a plan customer line, the frozen composition and the
  count KPI all use the **counterparty** (an ERP master). No territory or plan code uses a partner entity or service (a grep of both plugins finds only the permission name `ManagePartnerStructure`).
- The partner layer already exists next to them (`partner`, dated `partner_counterparty`, `partner_site`, interim owner
  `Partner.responsibleAdministratorId`) but nothing in territories or planning reads it.
- No for a rewrite of planning. The shipped lifecycle (immutable approved versions, frozen snapshot, remainder shown at every level,
  approval only through the external approvals service) matches ADR-004, which says to reuse it. The real differences are listed in
  section 2; most are additive (model registry, dimensions as typed targets, scenarios, quotas, KPI scheme), not a replacement.
- Territory move is the large item and belongs to ADR stage 3 (Sales Coverage), before stage 4 work on typed models.
- Recommended: re-key territory membership to the partner first (derive the counterparty view from it), keep every approved plan version
  as it is (counterparty snapshot), and let only new versions carry partner lines.

## 2. Requirement-by-requirement gap table

Size: S under a week, M one to three weeks, L more. Stage numbers follow `implementation.md`.

| ADR requirement | What exists today | Gap | Size | Stage |
|---|---|---|---|---|
| Territory members are partners (commercial) and sites (coverage) (ADR-003) | `partner_territory_member` (partner, channel, `kind`, `validFrom/validTo`; the counterparty table `territory_member` was dropped in #555) | Key is partner; no partner or site membership; no typed `territory_site_membership` | L | 3 |
| One account owner per partner, inherited from the primary territory, individual dated override | `Partner.responsibleAdministratorId` (comment: interim); counterparty manager derived from its territory (`docs/territories.md`) | Owner is an administrator column, not a dated assignment; derived on the counterparty, not the partner | M | 3 |
| Assignment targets a staff position, vacancy keeps the area | `territory_assignee.administratorId` (person); `ErpPosition` exists in access-control | Assignee is a person, no position link in territories (no link found; **unverified** beyond entity reads) | M | 3 |
| Overlap matrix, blocked publishing, unassigned gaps recorded | Partial unique index: one open primary member per counterparty and channel; product overlap refused with the other territory named; `counterpartiesWithoutTerritory`; coverage pages | Checks are per counterparty and channel, not per partner or site x product scope; no simulation of a new version before publishing found | M | 3 |
| Territory model and model version, publish a version | Territories are "always in force", changes count from today (`docs/territories.md`, "Effective dates") | No territory version or publish step; history is dated member and range rows only | M | 3 |
| Product scope with versions (brands, categories, SKUs, include/exclude) | `territory_product_rule`, `territory_product_range`, `sales_slice_set_rule` (dated include/exclude rules) | Dated rules exist; no named versioned `product_scope` shared by territory and plan | M | 3-4 |
| Typed plan models with allowed dimensions and granularity (ADR-004) | One plan shape: tree department > head > manager > customer, `sales_plan_line(kind, subjectId, metric)`; KPI slice filters (brand, product group, customer group, price type, organization, product rules) | No `planning_model`; the `kind` set is fixed in code; dimensions are filters of a KPI, not typed key columns of a target cell | L | 4 |
| Territory plan: month x territory x product group | Plan has `territoryId`, period at plan level (`periodStart/End`), product group via KPI filter | Month is the plan period, not a key column; one plan = one territory; yearly plan links to monthly ones only by period, no automatic split | M | 4 |
| Partner development plan: month x partner x brand | None. Customer line = counterparty ERP id; brand via KPI filter | Missing model; depends on the partner key above | L | 4 |
| Distribution plan: month x territory x brand | Count KPI "active customer base" on territory plans (counts counterparties, territory plans only) | Counts counterparties, not sites or partners; product-range territories answer "product range not counted" | L | 4-5 |
| Financial plan: month x company x brand | Department plan without territory (`IDX_sales_plan_department_period`); organization slice dimension | No company dimension as a target key; **unverified** whether a company-level plan is expressible | M | 4 |
| Immutable approved version, no two competing current editions | Statuses draft/submitted/approved/superseded; unique partial indexes: one approved and one open version per plan; territory plans cannot overlap in period (`SALES_PLAN_PERIOD_OVERLAP`) | Matches. Closing state ("closing") is not a status | S | 4 |
| `plan_scope_snapshot`: fixed dimension, rules and membership versions | `SalesPlanVersion.snapshot` jsonb: KPI definitions, slice sets per month, territory, head, assignee, members; `sales_plan_version_range` and `_rule` tables | Equivalent exists, but members are counterparty ids inside jsonb; no version number of the rules referenced | M | 4 |
| Allocation head > employees with remainder and reserve | Each parent line shows amount, children sum and unallocated remainder, negative = over-allocation; allowed where the approval rule says | Remainder is computed, not a stored reserve or `plan_allocation` row; no method (history, weights, seasonality), no dry-run; snapshot `baseline` is empty | M | 4 |
| Source target, child allocations and independent targets stored separately | `targetAmount` (from above), `proposalAmount` (bottom-up), `amount` (counting value) | Matches the three-value idea; independent quotas not modelled | S | 4 |
| Composition policies FIXED / DYNAMIC / HYBRID set by the model | Territory plan freezes members at `composedOn`; fact counts each customer on its membership days; revision re-takes composition | Behaves like fixed target base with dynamic fact; policy is not a model attribute (no such field found in the docs or entities read) | M | 4 |
| Approval route only in the external approvals service | Parts per level submitted through the approvals service, result applied, cancellation through it (`docs/external-approvals.md`) | Matches the intent (ADR names a workflow engine; the shipped service is the common approvals service) | S | 4 |
| Additive values checked, ratios and distinct counts not summed | Additive flag on KPI; counts never summed across levels, months or slices; margin recomputed | Matches | S | 4 |
| Plan scenarios, forecast, potential, `sales_quota` | None; stage 8 of `docs/sales-planning.md` "Later" | Whole entities missing | L | 6 |
| Metric definition with calculation version | `SalesPlanMetric`: code, unit, additive, fact source, filters, window, definition version | Single registry exists; no `supported_dimensions`, `time_semantics`, attribution policy fields found | M | 5 |
| KPI scheme: items, weights, thresholds, assignments, results | Only the metric definition is called KPI in code | No scheme, weight, threshold, assignment or result; bonus is a separate contour anyway | L | 6 |
| Attribution (`sales_attribution`: partner, territory, position, role, weight) | Fact is read from the analytics service per customer set and by membership days | No attribution rows, no auxiliary roles, no As Was / As Is / As Planned switch found | L | 5 |
| Plan history migration or archive (`implementation.md`) | Backfill of ranges for existing versions was best effort (`docs/sales-planning.md`, "Backfill") | Decision needed for the partner move, see section 3 | S | 3 |

## 3. Territory plans keyed by counterparty: must they move to partner, and what is the migration

### Current key (read in code and docs)

- `partner_territory_member(partnerId, channelId, kind, validFrom, validTo)`; open primary member unique per partner (#555; the counterparty table `territory_member` was dropped).
- `sales_plan_line(kind, subjectId, metric)`; customer lines carry the counterparty ERP id; `sales_plan_version_range.customerErpId`;
  `snapshot.members` are counterparty ERP ids (limit 50,000 ids per plan).
- Territory transfer requests snapshot counterparties; product ranges, violations and the count KPI work on counterparties.
- The fact request to analytics sends counterparty customer sets (`docs/sales-planning.md`, "Fact and plan against fact").
- The territory has `departmentErpId`, `channelId` and an administrator head and assignee; plan owner is an administrator.

### Target key per ADR

- ADR-003: primary and product commercial territories contain **partners**; coverage territories contain **sites**; owner inherited by the
  partner; a counterparty must not be stored as an independent copy of that responsibility.
- ADR-004: territory plan = month x territory x product group; partner development plan = month x partner x brand; distribution plan =
  month x territory x brand (sites). A partner's revenue is the sum of its counterparties without double counting (ADR-003 example).
- The partner side already guarantees a counterparty has at most one open partner (`IDX_partner_counterparty_open`, unique where
  `validTo IS NULL`), so a derived counterparty-to-territory view is unambiguous once the population is complete.

### Data and migration steps

1. Finish the partner population (unmanaged and unresolved lists, `PartnerEnsureService`) so every active counterparty with a territory
   member has an open partner. Unresolved ones stay in a migration queue, as `implementation.md` says; do not create fictitious partners.
2. Add partner membership (typed table with FKs, dated, same `[from, to)` rules and the same locks) and backfill it from the open
   counterparty members by the dated `partner_counterparty` link. A partner whose counterparties sit in different territories of one channel
   is a conflict list for the owner to resolve before cutover (the overlap matrix forbids two primary owners).
3. Make the counterparty view derived (counterparty > partner > territory) and drop the stored counterparty member as a second source of
   truth. Transfers, coverage pages, product ranges and the "without territory" control move to the partner key.
4. Plans: new versions compose partner lines; fact for a partner line is the sum over its counterparties valid on each day (reuse the
   membership-days logic, with the dated `partner_counterparty` link as one more dated layer).
5. Approved and submitted versions: keep as they are. Their frozen counterparty snapshot stays readable; no rewrite of lines or ranges.
6. Count KPI: unit becomes partner for the primary plans; site-based counting waits for site coverage territories and the delivery-site
   fact (ADR-006), so it stays a later slice.

### API and UI impact

- GraphQL: territory member inputs and lists (`addTerritoryMembers`, fills, transfers, `counterpartiesWithoutTerritory`, coverage and
  violation queries) take partners; plan line `kind` gets a partner kind; frozen customers and pairs lists show partners with the
  counterparties behind them. Codegen for both portals; i18n keys in ru and en.
- Manager portal: territory card (members tab, transfer dialogs, coverage pages) and plan card (Customers and Products tabs, line editor)
  change their subject picker; the partner card (`pages/partners`) gets territory and plan sections (the concept says plans sit inside it).
- Analytics: no new contract if the server expands the partner into counterparty sets; a partner-level call is optional. **Unverified**
  whether the call limits (50,000 ids, 200 calls) hold at partner scale; they hold in the sense that counterparties per set do not grow.

### Risks

- Lost history: a partner merge, split or retirement (`retiredIntoPartnerId`) repoints members; the membership must carry dates, and the
  past stays with the former holder as today.
- Immutable approved versions: they must not be touched; their snapshot is counterparty-keyed forever. A revision of an approved version
  mixing both keys needs one explicit rule (recommended: a revision re-composes on partners, the amounts of a counterparty line move to
  the partner line of its partner only when one-to-one, otherwise the owner re-enters them, shown through the existing
  `COMPOSITION_DROPS_LINES` confirmation).
- Scope snapshots and the 50,000-id limit: partner ids are fewer than counterparty ids, so the limit gets looser.
- Plan versus fact comparison across the cutover: the same period can have a counterparty-keyed target and a partner-keyed fact; compare
  at department and head level only for periods that straddle the cutover.
- Access: partner scope follows the owner and the reporting subtree (`docs/counterparty-ownership.md`); territory scope follows head and
  assignee. A partner whose counterparties are visible to different heads needs an explicit rule (not read; **unverified**).
- Concurrency: new writers take the same advisory locks in the documented order (`docs/concurrency.md`) and need a concurrent-writer test.

### Recommended order

1. Partner population complete and site-to-partner link checked (stage 2 leftovers).
2. Partner-keyed territory membership with derived owner (stage 3), together with the staff position assignment.
3. Plans compose partners (stage 4, first slice); old versions untouched.
4. Site coverage territories and the distribution plan (needs the delivery-site fact, stage 5).
5. Typed model registry, dimensions as target keys, allocation methods and stored reserve, then scenarios and KPI scheme (stages 4 and 6).

## 4. Decisions only the owner can make

Each has a recommended default.

1. **Access.** May a partner be visible to a head when only one of its counterparties is in his scope? Default: a partner is visible to
   the account owner's reporting chain only; other heads see the counterparty rows they already see, as today.
2. **Data model.** Is a partner whose counterparties are in different territories of one channel resolved by choosing one territory
   (default: the territory of the counterparty with the largest turnover over the last twelve months, confirmed by the owner per case)?
3. **Data model.** On a revision of an approved counterparty-keyed version, do we move amounts to partner lines when one-to-one and ask
   for re-entry otherwise (default), or keep the old lines until the period ends?
4. **Analytics.** Is partner turnover the sum of its counterparties' turnover, with the existing basis choice (orders or sales net of returns)
   kept per plan (default yes)?
5. **Analytics.** Does the active base for primary plans count partners (default) while site-based coverage waits for the delivery-site fact?
6. **Data model.** Do we add a model-level composition policy (FIXED, DYNAMIC, HYBRID) now, defaulting territory and partner plans to the
   current behavior (fixed base, dynamic fact), or only when a distribution plan is built (default: later)?
7. **Documents.** Are plans of other types (financial, distribution, site) needed before the KPI scheme? Default: no, partner move first,
   then the distribution plan, KPI scheme last.
8. **Money.** Is a stored reserve line (as in 300 = 120 + 95 + 70 + 15) required at approval, or is the displayed remainder with the approval
   rule enough (default: stored reserve only when the model allows it, remainder shown otherwise)?
9. **Access.** Is the account owner an assignment of a staff position (ADR-003) now, or does the interim administrator column stay until
   positions are used for territories (default: do it together with the partner-keyed membership)?
