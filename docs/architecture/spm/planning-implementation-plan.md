# Planning and territories: staged implementation plan

Date: 2026-12-13. Source: `planning-gap-analysis.md` (what exists versus ADR-003 to ADR-006) and `implementation.md` stages 3 to 6.
The ADRs are the decision; assumptions below are recorded, only the questions in each stage's "Owner questions" are open.
Packages are slices of 5 to 15 commits that ship through the audit and release gate one at a time (one open package).
`M` marks a package with a migration. Sizes are working weeks of one session.

## Principles

- Approved and submitted plan versions are never rewritten: their snapshot stays counterparty-keyed and readable.
- Every new writer of shared rows follows `docs/concurrency.md` (lock in a transaction, concurrent-writer test).
- Every package ships tests by `test-design`, access-control review, ru and en text, and screenshots of changed UI.
- No stored copy of responsibility on the counterparty once the partner key exists; the counterparty view is derived.

## Stage 2 leftovers (before stage 3 cutover)

| Package | Content | Size |
|---|---|---|
| P2.1 | Partner population complete: unresolved and unmanaged queues drained, site-to-partner link checked, defect worklists at zero or accepted | S, mostly data work |

## Stage 3: Sales Coverage

| Package | Content | Migration | Size |
|---|---|---|---|
| P3.1 | Partner-keyed territory membership: typed dated table with FKs, same `[from, to)` rules and locks, backfill from open counterparty members through the dated partner link, conflict list for partners spread over several territories of one channel, no cutover yet (read side shows both) | M | M |
| P3.2 | Cutover to partner membership: counterparty view derived (counterparty > partner > territory), transfers, coverage pages, product ranges and the "without territory" control move to the partner key; stored counterparty member retired | M | M |
| P3.3 | Account owner of a partner derived from the primary territory assignee with a dated individual override; the interim administrator column replaced; partner scope follows the owner's reporting subtree | M | M |
| P3.4 | Assignment to staff positions (vacancy keeps the area), territory access by position | M | M |
| P3.5 | Overlap matrix and gap checks per partner x product scope, blocked publishing, unassigned gaps recorded | | M |
| P3.6 | Named versioned `product_scope` shared by territory and plan; territory model version, publish step, simulation of a new version before publishing | M | L |
| P3.7 | Site coverage territories (typed site membership) | M | M, waits for the delivery-site fact |

Owner questions for stage 3 (defaults in brackets; recorded as assumptions until answered):
1. Visibility: a partner is visible only along the account owner's reporting chain; other heads keep seeing the counterparty rows they see today (default yes).
2. A partner whose counterparties sit in different territories of one channel: the owner picks one per case, the largest 12-month turnover is the hint (default yes).
3. The account owner becomes a staff position assignment together with the partner-keyed membership (default yes).

## Stage 4: Planning

| Package | Content | Migration | Size |
|---|---|---|---|
| P4.1 | Partner lines in plans: new kind, fact of a partner line = sum over its counterparties valid on each day, active base counts partners, revision of an approved counterparty-keyed version moves amounts one-to-one or asks for re-entry through the existing confirmation | M | L |
| P4.2 | Planning model registry (financial, territory, partner, distribution) with typed dimensions and granularity; month as a key column; existing plans mapped to the territory model | M | L |
| P4.3 | Allocation head to employees: stored reserve where the model allows it, methods (history, weights, seasonality), dry-run, baseline filled in the snapshot | M | M |
| P4.4 | Composition policy FIXED / DYNAMIC / HYBRID as a model attribute, defaults equal to today's behaviour; scope snapshot references the versions of rules and membership | M | M |
| P4.5 | Distribution plan (month x territory x brand): counts partners first, sites when the delivery-site fact exists | M | L |
| P4.6 | Financial plan with a company dimension (company-level plan expressible) | M | M |

Owner questions for stage 4:
1. Partner turnover is the sum of its counterparties, the basis (orders or sales net of returns) stays per plan (default yes).
2. A stored reserve line at approval only where the model allows it, the displayed remainder otherwise (default yes).
3. Order of plan types: partner move, then distribution plan, KPI scheme last (default yes).
4. Revision of an approved counterparty-keyed version: one-to-one move, otherwise re-entry (default yes).

## Stage 5: Performance

| Package | Content | Migration | Size |
|---|---|---|---|
| P5.1 | Metric definition fields: supported dimensions, time semantics, attribution policy, definition version | M | M |
| P5.2 | Attribution rows (partner, territory, position, role, weight) and the As Was / As Is / As Planned switch | M | L |
| P5.3 | Fact contracts and reconciliation of plan against fact per partner with the analytics service; call limits checked at partner scale | | M |

## Stage 6: Extension

Scenarios, forecast, potential, quotas, KPI scheme (items, weights, thresholds, results), presence observations. Not sliced yet; sliced when stage 5 closes.

## Order and dependencies

P2.1 > P3.1 > P3.2 > P3.3 > (P3.4, P3.5 in any order) > P3.6; P4.1 needs P3.2; P4.2 can start after P3.2 in parallel with P3.3 to P3.6; P4.5 needs P3.7 for the site part.
First slice: P3.1 (additive, no cutover, so it ships without changing what users see).

## Risks and checks

- Lost history on partner merge or retirement: membership carries dates, the past stays with the former holder.
- Plan against fact across the cutover: compare at department and head level only for periods that straddle it.
- Access: partner visibility to heads whose counterparties differ is question 1 of stage 3; until answered the default applies.
- Analytics call limits (50,000 ids, 200 calls) are unverified at partner scale; checked in P5.3.
