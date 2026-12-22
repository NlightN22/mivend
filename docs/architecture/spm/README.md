# SPM: agreed architecture decision set

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

This set is the target-architecture source of truth. Existing documents (`docs/territories.md`, `docs/territories-product.md`, `docs/sales-planning.md`, `docs/counterparty-ownership.md`, `docs/customer-metrics.md`) describe the current implementation until the migration slices land; where they differ, this set wins for new work.

## Purpose

Target architecture of commercial management. All 39 previously discussed decisions and 8 additional principles were agreed in dialogue; the set replaces the earlier draft `commercial-planning-architecture.md`. Another round of conceptual agreement is not required. The physical schema, integration details and extended credit management remain implementation topics.

## Architecture

Customer Master -> Sales Coverage -> Planning Core -> Performance. Shared dimensions, Identity & Access and the Metric Registry are independent. PostgreSQL holds operational invariants, Kafka carries events, ClickHouse serves analytical projections, the Go Analytics API computes metrics, Flowable routes approvals of domain decisions. No microservice per area. Do not build a universal EPM/EAV platform.

## Navigation and hand-off order

- [ADR-001: Partners, counterparties, sites and access](adr-001-client-model.md)
- [ADR-002: Sites and classifiers](adr-002-classification.md)
- [ADR-003: Territories and responsibility](adr-003-territories.md)
- [ADR-004: Multidimensional planning](adr-004-planning.md)
- [ADR-005: Metrics, targets, KPI](adr-005-metrics-kpi.md)
- [ADR-006: Active base, distribution, potential and lifecycle](adr-006-distribution-lifecycle.md)
- [ADR-007: Facts, attribution and history](adr-007-facts-attribution.md)
- [ADR-008: Credit management](adr-008-credit.md)
- [ADR-009: Data ownership and integrations](adr-009-data-ownership.md)
- [ADR-010: Commercial terms management](adr-010-commercial-terms.md)
- [ADR-011: Rights disable actions with a reason](adr-011-access-ux-disabled-with-reason.md)
- [Implementation plan, checks and acceptance](implementation.md)
- [UX-001: Common interface standard and glossary](ux-001-glossary.md)

Hand over the README, the needed ADR and its dependencies. The client model and classification precede territories; territories, metrics and attribution are needed by planning; every module respects data ownership. UX-001 holds common requirements, not a finished design.

## Key invariants

A partner has at least one counterparty and one site; a counterparty belongs to exactly one partner; there is no holding entity. A site can exist standalone; address and coordinates are mandatory; the address source and its confirmation are distinct. One effective account owner; commercial and coverage territories are independent; a product scope is a restriction. Overlaps are checked by atomic products and time. Planning is multidimensional and typed, an approved decomposition is reconciled, a fact is never counted twice, aggregation methods are explicit. Three plan composition policies: dynamic for sales and profit, fixed for coverage target programs. The existing credit model is kept until a separate design. Rights are not inherited automatically from commercial responsibility.

## Limits of this set

Repository sources and the physical database were not examined here; ADR numbers are logical, reconcile them with the registry when adding to the repository. No migration or code change is made by this set. Physical storage options and exact thresholds are not presented as agreed specifications. Sources of the earlier research were not re-verified.
