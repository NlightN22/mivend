# UI gap: screens implied by ADR-003 to ADR-006

Date: 2026-12-13. Status: analysis, no code changed. Update 2026-12-27: on main (the 1.1.222 package) the conflicts page (T08), gaps (T21), vacancies, partner lines (P08), allocation dialog (P12) and the planning model pages (P09) exist; the contextual help component exists (`MvHelpHint`); the distribution and financial plan screens (P15, P16) were not found. Statuses below are as of 2026-12-13.
Sources: ADR-003 to ADR-006, ADR-001/002/007/008/009 (only where they imply a screen of the same epics), `implementation.md` stages 3 to 6, `ux-001-glossary.md`, `planning-implementation-plan.md` and `planning-gap-analysis.md` (read from branch `docs/planning-gap-analysis`).

Status values. `backend-built`: the API exists, the screen does not. `built-on-prod`: the file exists on `origin/main` (release 1.1.176) and was opened. `built-in-package`: exists on a package branch only (branch in "where"). `not-built`: no screen or API in any branch.
Branches: C = `feat/p32-c-write-switch` (signed, goes to 1.1.178); D = `feat/p32-d-partner-members-ui` (in work, uncommitted worktree `/opt/mivend-wt-p32d`); P4.1 = `feat/p41-partner-planning` (backend plus client renames, in work); P4.2 = `feat/p42-planning-model-registry` (backend only, signed); CC = `feat/partner-credit-change` (in 1.1.175).
Paths are under `packages/manager/src/` unless noted. Package ids are those of `planning-implementation-plan.md`; "none" means the plan has no slice yet (stage 6 is not sliced).
Storefront: no screen of these epics exists or is implied (a grep of `packages/storefront/src` for territory and plan finds nothing); all rows are manager portal.

## Territories (ADR-003)

| id | ADR/plan reference | screen or element | portal | status | where | needs | planned package |
|---|---|---|---|---|---|---|---|
| T01 | ADR-003 territory list | Territories list | manager | built-on-prod | route `/territories`, `pages/territories/TerritoriesPage.vue` | read | - |
| T02 | ADR-003 | Create territory form | manager | built-on-prod | `/territories/new`, `pages/territories/TerritoryCreatePage.vue` | write | - |
| T03 | ADR-003 | Territory card, tabs members / range / transfers / assignees / plan / journal | manager | built-on-prod | `/territories/:id`, `pages/territories/TerritoryPage.vue` | read, write | - |
| T04 | ADR-003 members | Members tab keyed by counterparty | manager | built-on-prod | `components/territories/TerritoryMembersTab.vue` | counterparty member API | replaced by T05 |
| T05 | ADR-003 partners are members; P3.2 | Members tab, add dialog, fill dialog and transfer dialog keyed by partner (`addTerritoryPartners`, `closeTerritoryPartners`) | manager | built-in-package | C (`TerritoryMembersTab.vue`, `TerritoryAddMembersDialog.vue`, `TerritoryTransferDialog.vue`, `useAddTerritoryMembers.ts`) | write switch, depends on partner-territory read API (on main) | P3.2 (C) |
| T06 | ADR-003; P3.2 | Counterparties of a partner shown under a partner member row | manager | built-in-package | D (`components/territories/TerritoryPartnerCounterparties.vue`, uncommitted) | read | P3.2 (D) |
| T07 | ADR-003; P3.2 | Territory section on the partner card (which territory holds the partner: one primary territory across all segments) | manager | built-in-package | D (`components/partners/PartnerOverview.vue`, uncommitted) | `partnerTerritoryMembers` (on main) | P3.2 (D) |
| T08 | P3.1/P3.2 cutover | Conflict list: partners whose counterparties sit in several territories of one channel | manager | removed (#555, cutover tool dropped) | API only: `partnerTerritoryConflicts` on main; no page | read, owner resolves per case | P3.2 |
| T09 | P3.2 cutover | Parity report stored vs derived membership | manager | removed (#555, cutover tool dropped) | API only: `territoryCutoverParity` on main | read; temporary, may stay an API/ops check | P3.2 |
| T10 | ADR-003 transfer mid-month | Transfers tab and transfer request dialog | manager | built-on-prod | `components/territories/TerritoryTransfersTab.vue`, `TerritoryTransferDialog.vue` | read, write, approvals | - |
| T11 | ADR-003 head and assignees | Head dialog, assignees tab | manager | built | `TerritoryHeadDialog.vue`, `TerritoryAssigneesTab.vue` | write; position or person | done in P3.4 |
| T12 | ADR-003 lifecycle | Territory lifecycle dialog (close, reopen) | manager | built-on-prod | `TerritoryLifecycleDialog.vue` | write | - |
| T13 | ADR-003 product scope | Range (product rules) tab and rule cards, range transfer form and preview | manager | built-on-prod | `TerritoryRangeTab.vue`, `TerritoryRule*.vue`, `TerritoryProductTransferForm.vue` | read, write | replaced in part by P3.6 |
| T14 | ADR-003 coverage control | Coverage page (plan coverage, outside plan, unassigned, plan states) | manager | built-on-prod | `/territory-coverage`, `pages/territories/CoveragePage.vue` | read | keyed by counterparty until P3.2 |
| T15 | ADR-003 product overlap, base control | Product coverage page (violations, uncovered, sizes, refresh status) | manager | built-on-prod | `/territory-product-coverage`, `pages/territories/ProductCoveragePage.vue` | read | - |
| T16 | ADR-003 journal | Territory change journal tab | manager | built-on-prod | `TerritoryJournalTab.vue` | read | - |
| T17 | ADR-003 sales segments | Sales segments directory | manager | built-on-prod | `/planning/channels`, `pages/settings/SalesChannelsPage.vue` | read, write | - |
| T18 | ADR-003 owner per partner, override | Account owner of a partner: inherited from the primary territory, dated individual override, history | manager | built | `components/partners/PartnerOwnerDialog.vue`, `PartnerOwnerHistory.vue`; GraphQL `partnerOwner`, `setPartnerOwner`, `clearPartnerOwner` (`packages/plugins/partners/src/api/partner-owner.schema.ts`); migration 1791806600000 (`partner_owner_assignment`); `docs/partners-owner.md` | write, dated owner assignment | done in P3.3 |
| T19 | ADR-003 owner, hierarchy | Partner visibility along the owner's reporting subtree (list filter and scope badge) | manager | built | scope follows the owner's reporting chain (`docs/partners-owner.md`; `partnerOwnerSql` in `packages/shared`, partner scope in `packages/plugins/partners`) | scope read | done in P3.3 |
| T20 | ADR-003 positions, vacancy | Assignment to staff positions, vacancy marker, "vacancies with an area of responsibility" worklist for the head | manager | built | `TerritoryAssigneesTab.vue`, `TerritoryVacanciesPage.vue` | read/write, depends on P3.3 | P3.4 |
| T21 | ADR-003 overlap matrix | Overlap and gap checks per partner x product scope: blocked publish with the conflict named, gap/exceptions report | manager | built-in-package | P3.5: `/territory-gaps`, `pages/territories/TerritoryGapsPage.vue` (overlaps between territories, partners with gaps); the blocking message names the partner; named scope versions wait for P3.6 | read | P3.5 (P3.6 adds scope versions) |
| T22 | ADR-003 product scope versions | Named versioned product scope directory (brands, categories, SKUs, include/exclude), shared by territory and plan | manager | not-built | rules per territory only (T13); plan slice sets (`pages/settings/SliceSetsPage.vue`) are a separate directory | read/write, migration | P3.6 |
| T23 | ADR-003 model version, simulation | Territory model version: publish step, simulation of a new version before publishing, diff against current | manager | not-built | none | read/write, depends on T22 | P3.6 |
| T24 | ADR-003 composition rules, preview | Manual, automatic and combined composition with preview and explicit inclusions/exclusions on one interface | manager | partly built-on-prod | `TerritoryFillDialog.vue` (rule fill with preview); no combined rules, no exclusion from inheritance | write | P3.6 |
| T25 | ADR-003 coverage territories (sites) | Site coverage territory: members tab of sites, coverage owner | manager | not-built | `/sites` list exists (`pages/sites/SitesPage.vue`, `components/sites/SitesTable.vue`) without territory | write, waits for delivery-site fact | P3.7 |
| T26 | ADR-003 acceptance | Concurrent publishing conflict message, direct exclusion from inheritance | manager | partly built-in-package | P3.5: the concurrent-writer conflict already reads as the partner-named overlap message (channel lock plus exclusion backstop); direct exclusion from inheritance waits for P3.6 | write | P3.6 |

## Planning (ADR-004)

| id | ADR/plan reference | screen or element | portal | status | where | needs | planned package |
|---|---|---|---|---|---|---|---|
| P01 | ADR-004 plan list | Sales plans list | manager | built-on-prod | `/sales-plans`, `pages/sales-plans/SalesPlansPage.vue` | read | - |
| P02 | ADR-004 | Create plan form | manager | built-on-prod | `/sales-plans/new`, `SalesPlanCreatePage.vue` | write | model picker added by P4.2 |
| P03 | ADR-004 plan card | Plan card tabs lines / customers / products, lines tree, children editor | manager | built-on-prod | `/sales-plans/:id`, `SalesPlanDetailPage.vue`, `components/sales-plans/*` | read, write | - |
| P04 | ADR-004 lifecycle | Versions panel, diff panel, submit/approve through external approvals, cancellation request and decision | manager | built-on-prod | `SalesPlanVersions.vue`, `SalesPlanDiffPanel.vue`, `SalesPlanCancel*.vue` | write | - |
| P05 | ADR-004 snapshot | Frozen composition table, range changes, transfer changes, dismissed changes, drop confirmation | manager | built-on-prod | `SalesPlanFrozenTable.vue`, `SalesPlanRangeChanges.vue`, `SalesPlanTransferChanges.vue`, `SalesPlanDropConfirm.vue` | read | - |
| P06 | ADR-004 plan vs fact | Fact panel and count fact (active base), count split | manager | built-on-prod | `SalesPlanFactPanel.vue`, `SalesPlanCountFact.vue`, `SalesPlanCountSplit.vue` | read, analytics | counts counterparties until P4.1 |
| P07 | ADR-004 totals | Plan totals per partner | manager | built-in-package | `/planning/partner-totals`, `pages/sales-plans/PlanTotalsPage.vue`, `components/plan-totals/*` | read | keyed by partner in P4.1; operations, route and i18n renamed (#471 P2) |
| P08 | ADR-004 partner development plan; P4.1 | Partners tab (partner lines instead of customer lines), plan totals and coverage by partner | manager | built-in-package | P4.1 (`components/sales-plans/SalesPlanPartnersTab.vue`, renamed from `SalesPlanCustomersTab.vue`, `OutsidePlanTable.vue`, `planCoverageColumns.ts`) | backend in the same branch, depends on P3.2 | P4.1 |
| P09 | ADR-004 plan models; P4.2 | Planning model registry: list, create model (kind, dimensions), read-only system models | manager | not-built (backend signed) | API in P4.2 (`planningModels`, `planningModelKinds`, `createPlanningModel`); no page | read/write, new settings page | P4.2 |
| P10 | ADR-004 plan models | Model picker in plan create form and model name/granularity in plan card header | manager | not-built | none | read, depends on P09 | P4.2 |
| P11 | ADR-004 territory plan month key | Month grid editing (month x territory x product group) instead of one period per plan | manager | not-built | period is plan-level (`SalesPlanCreateForm.vue`) | write, migration | P4.2 |
| P12 | ADR-004 allocation | Allocation dialog: methods (manual, even, weights, history, seasonality), history base and period, dry-run, rounding, reserve | manager | built-in-package | `feat/p43-allocation-reserve`: `components/sales-plans/SalesPlanAllocationDialog.vue`, `previewSalesPlanAllocation`, `allocateSalesPlanLine` | write | P4.3 |
| P13 | ADR-004 reserve | Stored reserve line and approval block on unreconciled decomposition | manager | built-in-package | `feat/p43-allocation-reserve`: `sales_plan_allocation`, `PLAN_UNRECONCILED` on part submit | write | P4.3 |
| P14 | ADR-004 composition policy | Policy FIXED/DYNAMIC/HYBRID shown on the model and plan; per-model setting | manager | built-in-package | P4.4: policy column on the models list, policy panel with select on the model card, policy in the plan header (`PlanningModelDetailPage.vue`, `PlanningModelsTable.vue`, `SalesPlanHeader.vue`) | read/write | P4.4 |
| P15 | ADR-004 distribution plan | Distribution plan (month x territory x brand), active-base target | manager | backend-built | backend P4.5: distribution model `system-distribution`, distribution lines, fact by territory and brand, approval closed (`docs/sales-planning-distribution-plan.md`); the manager screen is not built | write, partners first, sites after P3.7 | P4.5 (screen: 352) |
| P16 | ADR-004 financial plan | Company-level financial plan (month x company x brand) | manager | backend-built | backend P4.6: financial model `system-financial`, company lines (`docs/sales-planning-company-plan.md`); the manager screen is not built | write | P4.6 (screen: 352) |
| P17 | ADR-004 scenarios | Scenario switcher (base, optimistic, stress) on a plan | manager | not-built | none | write, new entity | none (stage 6) |
| P18 | ADR-004 forecast | Forecast version and values next to the plan | manager | not-built | none | write, new entity, analytics | none (stage 6) |
| P19 | ADR-004 quota | Personal quota (month x position x metric) | manager | not-built | none | write, depends on P3.4 | none (stage 6) |
| P20 | ADR-004 plan composition on partner change | Mid-month partner transfer note on a plan (which policy applied) | manager | built-in-package | P4.4: `SalesPlanTransferChanges.vue` shows a note with the policy the plan froze | read | P4.4 |
| P21 | UX-001 | Contextual help component (info icon, short definition, link) and glossary terms for partner, territory, metric, target, KPI | manager, ui-kit | not-built | no component found in `packages/ui-kit/src` or manager | read | none |

## Metrics and KPI (ADR-005)

| id | ADR/plan reference | screen or element | portal | status | where | needs | planned package |
|---|---|---|---|---|---|---|---|
| M01 | ADR-005 metric definition | Plan KPI (metric) registry page: list, create/edit form | manager | built-on-prod | `/planning/kpis`, `pages/settings/PlanKpisPage.vue`, `components/sales-kpis/SalesPlanKpisTable.vue`, `SalesPlanKpiFormModal.vue` | read/write | - |
| M02 | ADR-005 typed filters, named reusable set | Slice sets list, detail, rules and members panels, create/end modals | manager | built-on-prod | `/planning/slice-sets`, `pages/settings/SliceSet*Page.vue`, `components/sales-kpis/Slice*.vue` | read/write, approvals | merged into P3.6 product scope |
| M03 | ADR-005 metric fields | Metric form fields: supported dimensions, time semantics, attribution policy, calculation version history | manager | not-built | form has code, unit, additive, source, filters, window | write, migration | P5.1 |
| M04 | ADR-005 KPI scheme | KPI scheme: items, weights, thresholds, cap, direction | manager | not-built | none | write, new entities | none (stage 6) |
| M05 | ADR-005 KPI assignment/result | KPI assignment to position/employee and period; result view with origin and method version | manager | not-built | none | read/write, depends on P3.4, M04, P5.2 | none (stage 6) |
| M06 | ADR-005, ADR-007 | Plan-vs-fact reconciliation view per partner, data quality states (unknown, zero denominator, zero fact) | manager | partly built-on-prod | fact panel (P06) per plan | analytics call limits | P5.3 |
| M07 | ADR-007 attribution | Attribution view and As Was / As Is / As Planned switch on fact screens | manager | not-built | none | read, new attribution rows | P5.2 |
| M08 | ADR-005 manager card | Manager card (KPIs, dynamics, lost, receivables) | manager | built-on-prod | `pages/team/ManagerCardPage.vue`, `components/team/ManagerCard*.vue` | read | KPI score block after M05 |

## Distribution and lifecycle (ADR-006)

| id | ADR/plan reference | screen or element | portal | status | where | needs | planned package |
|---|---|---|---|---|---|---|---|
| L01 | ADR-006 lifecycle fading | Fading customers worklist (state, shipment days, amount) | manager | built-on-prod | `/analytics/fading-customers`, `pages/analytics/FadingCustomersPage.vue`, `components/fading/*` | read, counterparty based | partner key with P3.2/P5 |
| L02 | ADR-006 computed state | Relationship state (new, active, declining, fading, lost, recovered) badge on partner card and lists; versioned method | manager | not-built | `state` column only on L01 | read, method version | none |
| L03 | ADR-006 manager reason and action | Reason and action record on a lifecycle transition, task hand-off | manager | not-built | none | write, task service | none |
| L04 | ADR-006 active base | Partner / counterparty / site active base figures with the method and period | manager | partly built-on-prod | count fact in plans (P06), counts counterparties | read | P4.5, P5.1 |
| L05 | ADR-006 target base coverage | Coverage per territory (active target sites / relevant sites), region split | manager | not-built | none | read, depends on P3.7 and delivery-site fact | P4.5 |
| L06 | ADR-006 delivery site | Delivery site on documents, delivery vs central warehouse caveat | manager | not-built | `/sites` list only | read, source system field | P3.7 prerequisite |
| L07 | ADR-006 observations | Site product observation entry and list (availability, source, reliability) | manager | not-built | none | write, new entity | none (stage 6) |
| L08 | ADR-006 potential | Potential estimate entry, share and unrealized potential | manager | not-built | none | write, new entity | none (stage 6) |
| L09 | ADR-006 assortment coverage | Assortment matrix per site/segment | manager | not-built | none | read, depends on L07 | none (stage 6) |

## Adjacent screens from other ADRs (context only)

| id | ADR | element | status | where |
|---|---|---|---|---|
| A01 | ADR-001 | Partner card tabs overview / structure / sites / finance / portal / history, structure dialog, create wizard | built-on-prod | `/partners/:id`, `pages/partners/PartnerPage.vue`, `components/partners/*` |
| A02 | ADR-001 | Defect worklists (unresolved, unmanaged, tax id, site, similar names) | built-on-prod | `/partners/defects`, `pages/partners/PartnerDefectsPage.vue` |
| A03 | ADR-008 | Credit panel and credit change modal with requests panel on the partner card | built-in-package | CC (`components/partners/credit/PartnerCreditChangeModal.vue`, `PartnerCreditRequestsPanel.vue`); in 1.1.175 |
| A04 | ADR-002 | Classifier directories (segments, market types) with assignment history | not-built | none found |

## Order of work

Territories (ADR-003):
1. Ship C, then D (P3.2): partner members, partner card territory section. Dependency: parity checked, population complete (P2.1). Size M.
2. T08 conflict page for the owner before cutover. Size S, depends on 1.
3. T18, T19 account owner and subtree scope (P3.3). Size M, depends on 1.
4. T20 positions and vacancy worklist (P3.4). Size M, depends on 3.
5. T21, T26 overlap and gap report (P3.5). Size M, depends on 1; benefits from 6.
6. T22, T23, T24 versioned product scope, model version, simulation (P3.6). Size L, depends on 1; absorbs slice sets (M02).
7. T25, L06 site coverage territories (P3.7). Size M, waits for the delivery-site fact.

Planning (ADR-004):
1. Finish P4.1 UI (P08): needs P3.2. Size L.
2. P09, P10, P11 model registry page, picker, month key (P4.2). Size M for UI on top of the signed backend, depends on P4.1 only for kind list.
3. P12, P13 allocation and stored reserve (P4.3). Size M, depends on 2.
4. P14, P20 composition policy display (P4.4). Size S/M, depends on 2.
5. P15 distribution plan (P4.5). Size L, partners first; depends on 2 and later P3.7.
6. P16 financial plan (P4.6). Size M, depends on 2.
7. P17, P18, P19 scenarios, forecast, quota: stage 6, not sliced; P19 depends on T20.
8. P21 contextual help component: S, independent, serves every page above.

Metrics and KPI (ADR-005):
1. M03 metric definition fields (P5.1). Size M.
2. M07 attribution view (P5.2). Size L, depends on P3.2 and P3.3.
3. M06 reconciliation per partner (P5.3). Size M, depends on P4.1.
4. M04, M05, M08 KPI scheme, assignment, result: stage 6, depends on T20, M03, M07. Size L.

Distribution and lifecycle (ADR-006):
1. L01 re-key to partner: S, follows P3.2.
2. L04 active base per unit with method and period: M, with P5.1.
3. L02, L03 computed lifecycle state, reason and action: M each; needs a versioned method and the task service.
4. L05 coverage per territory: M, depends on T25 and L06.
5. L07, L09, L08 observations, assortment coverage, potential: L, stage 6; data sources not confirmed.

## Open product questions

1. Observations and presence (ADR-006): which source will deliver the delivery site on documents and, if any, site-level availability and secondary sales? Without it L05 to L09 cannot be built beyond "own base" coverage.
2. Lifecycle (ADR-006): what are the concrete activity windows and thresholds for declining, fading, lost and recovered, and is the state computed per partner or per counterparty on first release?
3. Account owner (ADR-003): when a partner has several counterparties in different territories of one channel, who picks the territory and may the owner decision be recorded as a dated override instead of resolving the conflict list before cutover?
4. KPI (ADR-005): is a KPI scheme needed before the bonus contour exists, and which positions get a KPI result screen first (heads or managers)?
5. Planning (ADR-004): is a stored reserve line required for every model or only where the model allows it, and are scenarios (P17) wanted before distribution plans (P15)?
