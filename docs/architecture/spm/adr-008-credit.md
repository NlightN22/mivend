# ADR-008: Credit management

Date: 2026-12-09. Status: basic principle agreed; extensions need a separate design.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Agreed concept

The basic scenario stays the current one: one shared credit pool of the counterparty across all contracts. Separate settlements per contract do not cancel the shared limit. A partner-wide aggregate limit and individual contract limits are additional options, not mandatory manager fields. Contracts and debt stay on the counterparty; the partner is the unit of assessing aggregate risk, not a legal debtor.

| Level | Policy |
|---|---|
| Counterparty | The main limit across all contracts |
| Partner | Optional aggregate limit across counterparties |
| Contract | Optional narrower limit |

When an obligation is accepted, all applicable limits are checked. The sum of partial limits may exceed the shared one; the sum of actual accounted obligations may not. Example: a counterparty has 1 million, two contracts without own limits share one pool; a partner has 2 million, two counterparties have 1.5 and 1 million, so aggregate exposure is at most 2 million where such a limit exists.

## A separate specification is required before extensions

Define the composition of exposure (debt, order reserves, posted shipments, payments), prevention of double counting, currencies, overdue amounts, absence of a limit versus a zero limit, deferral, atomicity of parallel operations, reservation term, idempotency, exception approval, audit and the source of truth. Define the effect of a partner composition change under an active shared limit. Do not change the existing mechanism before checking the ERP and a separate approval of the specification.

## UX

A manager sees the main available limit and the reason for a block; additional levels are in the finance department's advanced settings. A limit change request goes through approval. The exact form and rights are separate.

## Acceptance of a future implementation

Two parallel orders do not exceed the shared pool; a contract limit restricts even with a free counterparty limit; a partner limit restricts the aggregate; cancelling an order releases the reserve exactly once.
