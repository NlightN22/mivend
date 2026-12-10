# Enforcing commitments (#469, design note, not implemented)

Design for the server-side use of the `enforced` mode of a contract commitment (`docs/contract-ownership.md`, "Commitments and
consumption"). Today `enforced` is stored and shown only; no order reads it. Nothing in this note is built.

## What is judged

A commitment has a `kind`, a `target` and a period (`volume`: quantity in the stock unit, `amount`: money without VAT in the contract
currency). The control compares consumption with the target and reports an order that **would take the contract over its target**:

`consumed(period) + share of this order in the commitment scope > target`

Only commitments with `mode = enforced`, `isActive`, on a contract that is not terminated and whose period contains the order's
business day (same day rule as check 3, `localIsoDay` of `orderPlacedAt`, today for an unplaced order). A `target` mode commitment is
a goal for reports and is never judged. The check describes a fact; it never writes, blocks or notifies (`docs/checks-and-policies.md`).

## Where it sits

A new order check, `erp.order-within-contract-commitment`, subject `order`, provider in `plugin-erp-integration` next to check 3
(`docs/order-contracts.md`), reading commitments through the counterparty plugin and consumption through the existing
`ContractCommitmentConsumptionService` (the analytics adapter stays behind `ContractConsumptionPort`; the dependency points one way).
Facts, no prose: `reason`, `commitment {uuid, number, kind, scope}`, `contract {uuid, number}`, `target`, `consumed`, `orderShare`,
`excess`, `snapshotAt`. The message key is rendered in both portal languages from the facts.

Stages: `checkout`, `pre-reserve`, `pre-send-to-erp`, `on-edit`, the same as the other ERP controls. Not `cart` and not `placement`.

## Mapping order lines to the scope

Order lines are judged against the contract the order resolved to (`docs/order-contracts.md`, "Which contract an order gets"); a line
without a resolved contract is check 1's finding and is skipped here. For each enforced commitment of that contract:

| Scope      | A line counts when                                                              | Same condition the analytics slice uses |
| ---------- | ------------------------------------------------------------------------------- | --------------------------------------- |
| `contract` | always                                                                          | none                                    |
| `brand`    | the product's direct manufacturer `externalId` equals `brandManufacturerId`      | `manufacturerIds`                       |
| `category` | the product is in the `cat-<productCategoryId>` collection or any descendant     | `productCategoryIds`                    |

The order's share is read from the lines, exact decimal arithmetic (`sumDecimals`), without VAT and without service lines, as the
consumption does:

- `volume`: line quantity converted to the stock unit by the storage-unit ratio (the order check data service, `storageUnitRatios`).
- `amount`: net line amount in the order currency, counted only when it equals the contract currency; money of different currencies
  is never added, and a mismatch yields no finding for that commitment (data it cannot judge is not a false positive).

A category scope must use the same descendant rule on both sides; the mapping function is one place, covered by a test that feeds the
same product to it and to the analytics slice builder. A line that matches several commitments counts once in each of them.

The order's own share replaces its earlier rows: consumption counts shipped sales, so a placed order that has not shipped is not in it
and is added exactly once. An order that is already shipped (re-run after the sale document arrived) must not be added again: the
share is dropped for an order whose sales document is present in the consumption window, and the order's own lines are not
double counted. Other open orders of the contract that are not shipped yet are **not** in the consumption either; see the open
decisions.

## Consumption source, freshness, failure

The consumption read is an external call and orders are judged under the order lock (`reserve-order:<id>`), which must not wait for
a network call (`docs/order-contracts.md`, check 3). So the provider never calls analytics:

- A **consumption snapshot** per commitment (`contract_commitment_consumption`: commitment id, `consumed`, `asOf`, `readAt`,
  `state`) is refreshed outside the order path: by a scheduled task (bounded batches, every N minutes, only enforced commitments of
  contracts with a term that includes today) and on demand after a commitment write or a contract renewal.
- The check reads the snapshot row in the same database. A snapshot older than the **freshness bound** (default 6 hours, a
  setting) is `STALE`; a missing row is `NOT_READ`; both are an explicit state, never zero.
- **Analytics unavailable** (the refresh fails, or the snapshot is stale or missing): fail open with an explicit finding of
  severity `info` and `reason` `commitment-consumption-unavailable` (facts: `commitment`, `state`, `snapshotAt`). The order is not
  judged, not blocked and not held because of it; the finding is shown so a person knows the commitment was not checked. A silent
  pass (no finding) and a block are both wrong. A failing provider follows the framework rule: logged, counted in the order
  check health data, the flow continues.
- Refresh failures are counted in the existing health surface; the task never swallows an error, and one failing commitment does
  not starve the others (keyset pages).

## Policy consequence

Policy rows per (check, stage, branch) like every other check; default `warn` at every stage (a new control starts as `warn`).
Allowed for an order: `info`, `warn`, `hold` at `pre-reserve` and `pre-send-to-erp` (the order waits in the confirmation queue, a
staff confirmation or a policy change releases it). `block` and `require-approval` are not offered by the order subject
today (the customer's order is always accepted); a hold plus the existing external approvals path is the way to a decision by a
person. If the owner wants an approval route, it is a new approval kind in the approvals service, not a local sign-off. The
unavailable finding is not a hold at any stage. Not a `hard` control: it can be disabled.

## Concurrency between parallel orders

Two orders of one contract can each fit alone and break the target together. The check reads the snapshot plus **only its own
share**, so both pass. Closing this needs a count of the other open orders of the contract that are not shipped yet:

- a reserved-share sum per commitment, read in the same transaction under a `contract-commitment:<contractId>` lock taken after the
  order lock (documented order: order lock, then commitment lock), and written at `pre-reserve` when the order passes;
- the decrement happens when the order is cancelled or ships (the sale document is then in analytics consumption).

Without it the control is advisory per order: the second order is flagged at its next recompute, after the first is stored. The first
version ships with the advisory form; the reserved-share sum is the next step if the owner decides it matters. Whichever is chosen,
the read-compute-write follows `docs/concurrency.md`.

## Test plan

- Unit: the line-to-scope mapping (contract, brand by direct manufacturer, category with descendants), the share arithmetic (units
  ratio, currency mismatch, service lines), the over-target comparison at the boundary (equal passes), the period and business-day
  rule, the freshness states.
- Real Postgres integration: the provider reading the snapshot under the order lock; a stale snapshot gives the `info` finding and
  no hold even with policy `hold`; a policy `hold` holds an over-target order at `pre-reserve`; refresh writes one row per
  commitment and a second run changes nothing; two parallel orders of one contract, one run under each order lock, with the outcome the
  chosen model gives (advisory: both pass; reserved-share: exactly one is flagged).
- Contract: the consumption call keeps the existing adapter contract test; no new external boundary.
- Access: findings follow the order visibility; the facts carry no figures for a role without the commitment read right.
- Idempotency: re-running the check on the same order gives the same stored result; the order's share is never counted twice once
  it has shipped.
- Not covered on purpose: a live analytics call (the local contour never calls a real source, `docs/testing-strategy.md`).

## Open owner decisions

1. Meaning of `enforced`: report an order that takes the contract **over** the target (the reading above), or something else (a
   shortfall against the target by period end, which is not an order check)?
2. Is the consumption without open (unshipped) orders acceptable, or must other open orders count (the reserved-share sum)?
3. Default consequence: `warn` everywhere, or `hold` at `pre-reserve` for enforced commitments from the first release?
4. Freshness bound (6 hours proposed) and refresh interval.
5. Should an over-target order ask for an approval (a new kind in the approvals service) instead of a plain hold?
6. Does the customer see anything (the storefront shows only a generic soft note today), or is the finding staff-only?
