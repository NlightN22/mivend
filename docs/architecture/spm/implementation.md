# Implementation plan, checks and acceptance

Date: 2026-12-09. Status: work plan; technical verification not performed.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

The input document reports tens of thousands of counterparties in production, a sizeable share without a group, far fewer distinct tax ids than records with several records per tax id, and a few hundred records whose head counterparty differs from the one expected. These figures must be re-verified before migration; do not treat every match as a duplicate or a holding.

- Inventory and an immutable export of sources, field owners, ERP id reconciliation.
- Build candidates from confirmed commercial links, the head counterparty and tax id/registration code. Verify the head-counterparty links, distinguish duplicates, branches and independent purchasing centers. Do not merge doubtful records automatically.
- Create working partners with the first counterparty and site atomically. Unresolved records go to a migration queue outside the mandatory working invariant; do not create fictitious counterparties. The remaining single records may get a separate partner by an approved rule.
- Move trading points to Site, ensure a mandatory site for every partner and coordinates; mark unconfirmed addresses. Move data keeping the ERP mapping; address normalization, search for shared-site candidates, manual confirmation of ambiguous matches.
- Move owners to positions and territories. Detect conflicting assignments and gaps. Do not publish a conflicting model.
- Keep the Vendure Customer-counterparty links and rights, run negative access tests. Do not grant new rights automatically.
- Migrate existing plans if they have value, or archive and recreate with an explicit decision. The input document says plans are almost empty, which lowers migration cost but does not remove reconciliation.
- Backfill facts by counterparties and sites where reliably known; attribution with reconstructed history marked. Reconcile financial totals with the ERP. Trial run, decision log, rollback/cutover, repeatability and a discrepancy report.

## Acceptance scenarios

| Scenario | Expected result |
|---|---|
| One partner, many counterparties, many Customers | one commercial card, rights of each counterparty isolated |
| A group of companies with independent purchasing | separate partners without mandatory holding grouping |
| A partner with sites in three regions | one account owner, different physical coverage zones |
| Two counterparties use one site | one site in the distinct active base |
| A primary manager and a dedicated brand manager | non-overlapping primary product scopes |
| Two assignments on overlapping brands | publishing blocked or the conflict explicitly resolved |
| Shipment to a central warehouse | no automatic activity of all stores |
| Site unknown | partner fact counted, physical coverage not invented |
| Manager change mid-month | historical fact kept, current portfolio changed |
| SKU classification change | original plan and historical attribution kept |
| Plan 300 and allocation 285 | reserve 15, not 585 of total plan |
| Plan by territory only | unknown brand detail cannot be derived |
| 30 and 25 active partners with 10 in common | distinct total 45 |
| Return and a repeated Kafka event | correct effective fact without duplicates |
| Late sales invoice | attribution by business date, controlled recalculation |
| Approved plan version | changed only by a new edition |
| No data on SKU availability | unknown, not confirmed absence |
| A user of one counterparty in a shared group | other counterparties' documents inaccessible |

## Stages

1. Approve the ADRs, glossary, data owners, fact granularity, responsibility and access policy. Fix module boundaries and the event contract.
2. Customer Master: partners, dated links, sites, migration and access. Holdings are not implemented.
3. Sales Coverage: independent partner owner, territories, positions, product scopes, uniqueness and coverage checks, versions.
4. Planning: models, targets, versions, allocation, reuse of existing approvals. First models: financial, territory, partner, distribution.
5. Performance: facts, attribution, metrics, analytics and reconciliation. Define fact contracts already at stage 1; develop in parallel where possible.
6. Extension: presence observations, forecasts, potential, quotas, KPI and incentives, scenarios and optimization.

The MVP does not require a universal model editor, a complex holding graph, share attribution, a custom formula language, a full EPM or market distribution without sources. But architectural boundaries and semantics must be defined now.

## Checks before physical implementation

These are not open questions of the agreed business concept but technical research tasks:
- Sources of the actual delivery site, secondary sales and observations; completeness of addresses and coordinates.
- Real tables, APIs, indexes and load; choice of a typed SQL schema, concurrent set checks and publishing.
- Vendure Customer/User/Channel and ERP links; current authorization and isolation.
- Actual ERP semantics of groups, market, channels, price types and contracts; B2B/B2C migration.
- Accounting methodology of VAT, currencies, returns, cost; rules for unknown attribution.
- Existing plan versions, Flowable and staff positions: reuse, not rewrite without grounds.
- Availability of history, concrete thresholds of activity and lifecycle; quality control and ERP reconciliation.
- Ownership of each field and migration rollback. The extended credit contour is a separate specification.

## References of the original research

- Vendure Customer / User: https://docs.vendure.io/current/framework/core-concepts/user-management ; https://docs.vendure.io/current/framework/reference/typescript-api/entities/customer
- Dimensional modeling: https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/
- Numeric distribution: https://marketing-dictionary.org/n/numeric-distribution/

The links were carried over from the earlier document and were not re-verified in this step.
