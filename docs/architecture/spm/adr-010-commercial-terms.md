# ADR-010: Commercial terms management

Date: 2026-12-12. Status: agreed by the owner at the conceptual level; the retro-bonus and marketing activity parameters and forms wait for the owner's detailed concept (marked below). Logical entity names are not the approved physical schema.

Basis: the commercial terms concept of 2026-12-12 and a gap analysis of the current code (`docs/pricing.md`, `docs/contract-commitment-tracking.md`, `docs/sales-planning.md`, ADR-001, ADR-004, ADR-005, ADR-007, ADR-008, ADR-009). This ADR replaces nothing that is already built; where it differs from the current implementation, it wins for new work.

## Purpose

Build the sale around the commercial terms of the partner, not around marketing. A marketing activity is one tool of giving a benefit. Terms are split by nature, scale, period and risk into four levels, all through one calculation, one trace of what was applied, one scope component and the existing approval path. There is no separate Promotion Service and no new service: the module lives in the mivend server that serves both portals and reuses partners, counterparties, contracts, territories, products, orders, plans and commitments.

## The four levels

| Level | Entity | Purpose |
|---|---|---|
| 1 | PriceAdjustment | Operative adjustment of one order or line, seconds to minutes |
| 2 | SpecialCommercialTerms | Individual terms for a period, minutes to hours |
| 3 | RebateAgreement | Reward for a reached result against a plan and a commitment |
| 4 | MarketingActivity | A complex initiative with a goal, budget and evaluation |

The base pricing policy (price types, contract prices, floor) stays below them as the foundation. The levels classify decisions; they are not the order of applying discounts. The approval route depends on risk, not on the document type. The manager portal section is called "Commercial terms" (overview, special terms, rebate programs, marketing activities).

## Owner decisions (2026-12-12)

1. **ERP retro-bonuses are finished.** Their documents are not extended; the ERP ones that have ended are marked for deletion, and the portal rebate programs start from 2027-01-01. The portal mechanics cover at least everything the ERP ones did. The ERP is not an obstacle: where the ERP must learn something, we publish it through the Integration Service (`docs/external-approvals.md` boundary: the scope of mivend ends at publishing). The mirror (`retro-bonus` plugin, ERP setup rows and the credited-bonus feed) stays read-only until the last ERP program ends, then it is removed.
2. **Instant accrual on a sale and reversal on a return** is a mechanic of the rebate, solved by accrual slices (a period of a few days or a week) over shipped sales net of returns, not by tying each bonus to a document. Tying to a document is a later, optional mechanic and does not need an ERP exchange.
3. **Within the price levels the largest benefit still wins** (special terms, marketing discount, operative discount), but what was considered and what won is recorded every time. A stacking policy is not introduced now. The retro-bonus is not a competitor in that choice: it is a reserve below the sale price.
4. **The floor price accounts for everything, including the retro-bonus reserve.** The floor check runs on the effective revenue after the reserve, not on the sale price alone.
5. **The decision trace is mandatory** and is part of the foundation.
6. **Plans and commitments stay separate planes** (commitment minimums of the counterparty versus our own plan); a rebate references both by id and never duplicates them.
7. **Stage 0 and stage 1 are merged**: the whole foundation is laid at once, and the rebate and the marketing activity are added on it by the owner's concept.

## Price waterfall and the resolution rule

Per line, in this order (illustrative figures are not norms):

| Step | Rule |
|---|---|
| Base price | price type of the contract, as today |
| Special terms | largest applicable benefit among the special terms |
| Marketing discount | largest applicable benefit among the activities |
| Operative discount | within the authority, or approved |
| Sale price | result of the three steps above |
| Rebate reserve | expected rebate on this sale |
| Effective revenue | sale price minus the reserve |
| Cost and margin | see the open decision on the cost source |

The section name, its four tabs, the four levels with their entity names, the two scale models, the three margin scenarios, the usual approval route and the waterfall order are proposals of this ADR until the owner confirms them (the owner confirmed the principles above, not these forms).

Resolution: within one step the largest benefit wins; a markup does not compete with a discount. The order of the steps, the base of every discount, rounding and the split of an order-level discount into lines are fixed and deterministic. Mivend computes the facts: the effective revenue after the reserve and three margin scenarios (without the rebate, with the expected rebate, with the maximum possible rebate). It sends them to the approvals service, whose decision tables choose the scenario and decide; mivend holds no threshold and no scenario choice.

## Decision trace (BenefitApplication)

For every priced line the trace stores: the rule id and its version, the source (special terms, activity, rebate, operative), the base of the calculation, the amount, the share per line, the candidates that were considered with the reason each lost or did not apply, and the financial context (floor, margin scenario). It is written when the order is confirmed (idempotent by order uuid and version, not at every recalculation) and read by the manager portal as "why this price". A client never sees the cost, the margin or internal limits. Pricing itself stays recalculable until confirmation. A rule that changes after confirmation never changes a confirmed trace.

## Applicability scope and the benefit rule

One shared component describes who and what a rule applies to; no mechanic gets its own filter builder. It is a managed catalog of attributes and operators (not free SQL): partners (group, segment, status), counterparties and contracts, territories, channels, assortment (SKU, brand, category, supplier, product group), order facts (amount, quantity, weight, basket), sales history, commitments, finance (debt, overdue, payment terms), organization, logistics.

- AND/OR groups, include and exclude, separate conditions for participation, triggering and the object of the benefit (buy A, discount on B).
- A preview of the selection (counts and examples) and a check of one partner, product or order with the reason per criterion.
- Each rule states whether its membership is dynamic or frozen at approval, which long programs need.
- It builds on the shared list filter engine and the product selection rules; the four current shapes (discount rule, ERP setup document, retro-bonus rule, discount grant) are migrated onto it step by step, never mirrored.

BenefitRule is the common part of special terms, rebate and activities: conditions, scope, type and size of the benefit, scale, base, compatibility, moment of giving, financial limits. An operative adjustment reuses the same calculation and trace without being a long rule.

## Level 1: PriceAdjustment

A first-class record of the manual change: type (percent, amount, target price), value, base, a coded reason from a catalog (competitor offer, negotiation, volume, other), the initiator and position, the version of the authority used, the result of the financial check and the approval id. Today `requestPriceAdjustment` runs under the check `manager.price-adjustment-floor` with the consequence require-approval: the price applies at once and the order-level floor approval holds the order (`docs/access-control.md`, `docs/external-approvals.md`); this stays, and the record above is added to that path. After the order is placed staff only reduce a discount (`docs/controls-outside-policies.md`, rows on the line discount); raising goes through `requestPriceAdjustment`. The order editor shows the floor, the margin scenarios and the reserve of the rebate.

## Level 2: SpecialCommercialTerms

Portal-owned, versioned: partner (narrowed by counterparty or contract), scope, benefit and its base, period, reason, a counter-obligation (a link to a ContractCommitment or an explicit exception allowed by policy), responsible person, consequences of non-fulfilment (stop for the future, no renewal, recalculation only when the agreement says so and it is legal), status. The system estimates the cost of the concession and the margin; missing data is shown as missing, never as a made-up forecast. Statuses: draft, review, approval, approved, scheduled or active, ended, with return, rejection, suspension and cancellation per entity. The existing portal discount grant becomes the first form of this entity.

## Level 3: RebateAgreement (parameters and forms: owner's concept pending)

- Partner, optional counterparty or contract, recipient of the calculation; a reference to the plan and to the commitment; measurement and settlement periods; scope of counted sales; metric, base, thresholds, rates; extra conditions (payment discipline, assortment, brand share); maximum amount; compatibility and the source of funding.
- Two scale models: a rate on the whole turnover once a threshold is reached (with revaluation of earlier accruals) and a progressive rate per step.
- Mechanics: volume, turnover, growth, plan execution, assortment, payment discipline, purchase structure, combined.
- Accrual by slices over shipped sales net of returns, without VAT and services (the recognition already used by commitments); the states are kept apart: expected, accrued, approved, paid. A forecast is never shown as a guaranteed payout.
- The manager portal shows progress, the missing volume, the economics, the expected reward and the risk; the storefront shows the program, the current and the next level and the counted purchases, without internal margins.
- ADR-005 says a bonus payment is a separate contour; this ADR gives the rebate its own settlement records and does not put payments into KPI results.

## Level 4: MarketingActivity (parameters and forms: owner's concept pending)

Goal, owner and responsible department; period, scope, participants and exclusions; one or more typed benefit mechanics (percent or fixed discount, fixed price, volume steps, order threshold, buy X get Y, bundle, gift, free delivery, rebate); a promo code is only a condition of activation; budget and source of funding, supplier compensation; a baseline without the activity against the forecast with it, extra costs, margin limits; limits, compatibility and priority; client materials; approval, version, status, history, plan against fact. An activity may grant a rebate to a group without creating an agreement by hand, with accrual and settlement kept per recipient.

## Authority and approval

Thresholds and approvers stay in the approvals service (decision tables in Work); mivend holds no thresholds and no approver list, and sends facts. The facts are extended beyond the percent to the cost of the concession, the margin scenarios, the amount, the brand and category, the channel and the territory, the term and the size of the scope. New approval types (special terms, rebate, activity) need a request body in the shared contract and rows in Work. Self-approval is skipped by the service. Typical route: inside the authority, none; above it, the head; standard rebate, simplified; non-standard, financial plus commercial; a significant change of approved terms is a new version and a new approval. Applied terms stay reproducible.

## Controls

Every new control and its consequence is a check with a policy row (subject, trigger, consequence) in the checks framework (`docs/checks-and-policies.md`), never a guard inside the calculation. Named here:

- The existing floor checks (`manager.price-adjustment-floor` and the order-level floor check) change their input to the effective revenue after the rebate reserve; their consequences stay as set by policy.
- New checks, each with its own policy row: the term of a special terms or activity against the order date, the counter-obligation presence, the budget or limit of an activity, the discount cap if one is introduced later.
- A floor breach and a credit breach are hard bans decided only by the approvals service (owner rule 2026-11-30): no manager override, mivend fails closed when the service cannot answer.

## Execution and concurrency

Preview of a cart consumes no limits. A limited budget or limit is reserved when needed and fixed at order confirmation under the lock of its row; fixation is idempotent by order uuid and version; concurrent orders, cancellations and returns must not double count or overdraw (a concurrent-writer test on real Postgres per `docs/concurrency.md`). Every entity has a uuid, a human number from a sequence and a version (`docs/identifiers.md`).

## What already exists and what changes

| Area | Today | Change |
|---|---|---|
| Calculation | one resolution for catalog, cart and order; max wins; one promotion for order-level discounts | keep the single path; add the steps of the waterfall and the trace; no second engine |
| Retro-bonus | ERP mirror, display only; the counterparty side narrows the rule, the product side is validated and stored, the amount and quantity conditions are not matched against an order | new RebateAgreement; mirror removed after the last ERP program |
| Special terms | ERP setup documents (read-only) and portal grants for a customer list | one SpecialCommercialTerms entity with period, scope, obligation |
| Promotions | ERP promo rows approximated as percent | MarketingActivity with real mechanics, budget, plan against fact |
| Scope | four separate encodings | one shared scope component |
| Cost, margin | purchase price type (confidential) and gross profit in analytics | open decision below |
| Authority | in Work, sees the percent | extended facts; Work contract bump |
| Plans and commitments | separate, unlinked | referenced by id from terms and rebates |
| Client portal | no programs or progress | programs, level, progress, applied discounts |
| Manager navigation | discounts registry, approvals | section "Commercial terms" |

## Stages

**Stage 1: foundation, all four levels in the model.** Decision trace; shared scope and BenefitRule with preview and per-criterion check; the waterfall steps with the floor on the effective revenue; PriceAdjustment record with the reason catalog and the extended facts for Work; SpecialCommercialTerms with the link to a commitment; the nav section; the data model of the rebate and of the marketing activity laid down by the owner's concept so that stages 2 and 3 add behavior, not structure.

**Stage 2: rebate programs, live from 2027-01-01.** Agreements, scales, accrual slices with returns, progress, approval, settlement, the client view, retirement of ERP programs. The date is tight: if stage 1 slips, the first programs start with the simplest mechanics (volume and turnover, whole-turnover scale) and the rest follows.

**Stage 3: marketing activities.** Templates and the mechanics constructor, mass programs with participants, budgeting, forecast, plan against fact.

## Open decisions (each needs its own short note before the stage that uses it)

1. Recipient and attribution: rebate on the partner, on a counterparty or on a contract, and how turnover is spread between the counterparties of a partner (ADR-001, ADR-007). Recommendation: the agreement is on the partner, the recipient is chosen at the agreement, turnover follows the dated partner-counterparty link.
2. Recognition of turnover for the rebate: shipped net of returns without VAT (as commitments) or also payment. Recommendation: shipped net of returns; payment only as a separate condition (discipline).
3. Cost source and VAT basis for the margin: gross profit from analytics on sales, or a cost kept in mivend. The concept leaves it open.
4. Cap and compatibility of benefits (discount cap, group-exclusive): deferred by the owner; revisit when stacking is needed.
5. Revaluation rule for the whole-turnover scale when a threshold is reached late.
6. Migration of the four rule shapes to the shared scope, and the end of the ERP setup documents.

## Limits of this ADR

Numeric norms, mockups and examples in the concept are illustrative and are not approved norms. The decision tables in Work were not examined. The physical schema, the GraphQL and the Work contract are specified per stage. No code or migration is changed by this ADR.
