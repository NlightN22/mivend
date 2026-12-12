# ADR-009: Data ownership and integrations

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Source-of-truth matrix

| Entity | Owner |
|---|---|
| Partners, sites, territories, assignments | Domain modules of the Manager Portal |
| Counterparties, contracts, products | ERP, with explicit field ownership |
| Credit terms | Partner limit and term: the partner, written only by the credit-change approval. Counterparty and contract credit terms: ERP until the credit specification |
| Rebates, special terms, marketing activities | The portal (ADR-010); ERP retro-bonus setup rows stay a read-only mirror until the last ERP program ends |
| Customer | Vendure |
| User identity | The authentication contour / Vendure per integration |
| Plans and versions | Planning Core |
| Metric methods | Metric Registry |
| Primary business facts | ERP |
| Analytical projections | ClickHouse |
| Approvals | Task service / Flowable (process state, not domain data) |

By the source document the ERP owns counterparty activity, credit, deferral, price type, main contract and bank account; the portal edits name, tax id, registration code, addresses, contacts, group label, owner and team. This describes current capabilities, not permission for dual ownership. Check every field, sync direction, conflict and rights; define one authoritative source. Owner decision (2026-12-09): the authoritative source of the counterparty identity and contact fields (name, tax id, registration code, addresses, contacts, group label, owner and team) is the portal; the ERP follows our changes. The ERP stays authoritative for activity, credit, deferral, price type, main contract and bank account. Organizational structure, geography and classifiers: assign owners after auditing existing modules.

## Partner scope and branches

A partner has no branch; its counterparties do, and two counterparties of one partner may sit in different branches. Two scopes apply independently. Who sees the partner (list, card, its sites and counterparties) follows the partner scope: the responsible person and the reporting subtree, or everybody for the whole-company scope, never a branch. What is shown inside a visible partner follows the counterparty scope of the caller: its counterparties, their sites and the counts are only the ones the caller may see, so a branch A reader of a partner spanning branches A and B gets the branch A counterparty only and a count of one, and nothing marks that a hidden one exists. Orders and receivables stay with their own scopes and are not shown at partner level; the partner credit limit and term are explicit figures (ADR-008) read with `ReadCounterpartyCredit` and are never a sum of the counterparties, so they reveal no hidden counterparty. Pinned by `access/partner/partner-branch-span-access.test.ts`; the rule is in `docs/access-control.md`.

```mermaid
flowchart TD
    ERP[ERP] --> M[Customer Master]
    ERP --> K[Kafka]
    M --> C[Sales Coverage]
    C --> P[Planning]
    R[Metric Registry] --> P
    F[Flowable] <--> P
    F <--> C
    M --> K
    C --> K
    P --> K
    R --> K
    K --> CH[ClickHouse facts and projections]
    CH --> API[Go Analytics API / gRPC]
    API --> UI[Manager Portal]
    UI --> M
    UI --> C
    UI --> P
    V[Vendure / Customer Portal] --> M
```

PostgreSQL is the source of operational entities, versions and invariants. Kafka carries integration events with a schema version, aggregate ID, event ID, sequence and effective time. Transactional outbox, idempotent consumers, reprocessing, lag and error monitoring, ERP <-> analytics reconciliation. Kafka is not a distributed transaction. ClickHouse holds facts and analytical projections, not a source of permissions or approved plans. The Go Analytics API gives one semantics of metrics, filters and aggregations. Separately ensure freshness and access separation of analytics. Do not allow bypassing authorization through filters, exports and aggregates. The existing Vendure/ERP order contour is kept.

API: typed dimensions, an explicit As Was/As Is/As Planned mode, model/version/metric identifiers, period, allowed filters, pagination, freshness date, completeness. For plans: bulk update with optimistic locking, dry-run allocation, validate/publish, version comparison. For territories: preview of composition and conflicts. For large volumes: asynchronous domain jobs inside the system with observability and idempotency.

Reuse mature libraries for table editing, virtualization, calendars, charts, geocoding, decimal arithmetic and schema validation. The choice of concrete libraries and UI is a separate design.

## Acceptance

An event repeat does not double a fact; projection lag is visible; losing the Kafka connection does not lose committed changes; server-side authorization applies to aggregates, exports and analytical filters too.
