# ADR-010: Commercial terms management

Date: 2026-12-12. Status: agreed by the owner at the conceptual level (the concept of three parts, 2026-12-12). Logical entity names are not the approved physical schema. Examples, figures and mockups in the concept are illustrative, not norms.

Basis: the owner's concept (commercial documents, rules and settings, portal interfaces and integrations) and a read of the current code (`docs/pricing.md`, `docs/contract-commitment-tracking.md`, `docs/sales-planning.md`, `docs/checks-and-policies.md`, ADR-001, 004, 005, 007, 008, 009). This ADR replaces nothing already built; where it differs from the implementation, it wins for new work.

## Purpose and boundaries

Build the sale around the commercial terms of the partner, not around marketing. A marketing activity is one tool of giving a benefit.

- No separate Promotion Service and no new service: the module lives in the mivend server that serves both portals and reuses partners, counterparties, contracts, territories, products, orders, plans, commitments, approvals and analytics.
- **The operative discount and the price adjustment in an order already exist** (limits by position, approvals, holds). No new PriceAdjustment entity, registry or approval path is created; the existing calculation is extended only to account for the new benefits, compatibility and the full economics.
- **Commitments already exist** and are referenced by id; no parallel directory and no copies. An approved version or a snapshot of the essential terms is kept for reproducibility.
- New working documents: special commercial terms, individual rebate agreement, mass rebate program, marketing activity. The rebate settlement is a derived operational document, mostly automatic.
- A rebate for a result is preferred to an unconditional concession, as a management policy and not as the technical order of applying discounts.

## Owner decisions (2026-12-12)

1. **ERP retro-bonuses are finished.** Their documents are not extended; ended ones are marked for deletion; portal rebate programs start from 2027-01-01 and cover at least everything the ERP ones did. Where the ERP must learn something it is published through the Integration Service (mivend's scope ends at publishing). The ERP mirror (`retro-bonus` plugin) stays read-only until the last ERP program ends, then it is removed.
2. **Instant accrual on a sale and reversal on a return** is solved by accrual slices (every few days or weekly) over shipped sales net of returns. Tying a bonus to a document is a later optional mechanic and needs no ERP exchange.
3. **Within a price step the largest benefit wins**, always with a record of what was considered and what won. Stacking and caps are configurable compatibility policies, off by default. The retro-bonus is a reserve below the sale price, not a competitor in that choice.
4. **The floor price accounts for everything, including the rebate reserve.**
5. **The decision trace is mandatory** and part of the foundation.
6. **Plans and commitments stay separate planes**; a rebate references the commitment (and optionally a plan) by id and never duplicates them. A plan change never changes an approved agreement.
7. **The foundation is laid at once** (former stages 0 and 1 merged).

Owner decisions are the section above; everything else in this text, such as the conservative margin scenario for limits, the waterfall order, the conditional roles and the template list, is a design choice of this ADR to be confirmed at the stage that uses it.

## Components

Logical components, not a table each; existing entities are not duplicated.

| Component | Defines |
|---|---|
| ApplicabilityScope | To whom, where and on which products a rule applies |
| Conditions | When the rule triggers |
| BenefitRule | What the client gets and how the benefit is calculated |
| CalculationBase | Which records and amounts the benefit accrues on |
| Constraints | Limits, budget, margin |
| CompatibilityPolicy | Compatibility, exclusions, priority, order |
| MechanismTemplate | A ready configuration with the variables a user may set |
| CommercialAuthority | The existing authority by position, extended |

Scope, trigger and the object of the benefit are independent (buy A, discount on B). A user of a document picks a template and values; an administrator maintains the catalog of allowed mechanics.

## Slice catalog and scope builder

A slice is a managed selection by context, never free SQL. The catalog stores for every attribute: key, name, type, unit, allowed operators, source, contexts, access rules, freshness, meaning of a missing value, definition version; aggregates add period, accounting event, returns rule, currencies and units. Contexts: partner, counterparty and contract, territories, channel (not mixed with the ordering interface), product, order, sales history, commitments, finance, organization.

Builder: simple filters by default; an advanced mode with AND/OR groups, include and exclude, ranges, saved slices. A group of counterparties in any scope is the group and all its subgroups, each member counted once (the shared engine does this). An empty scope never means unlimited: all participants or the whole assortment is chosen explicitly. An exclusion overrides an inclusion by default. Each rule is dynamic or frozen at approval or connection; history of applicability is kept. A preview shows criteria, composition, reasons for inclusion and exclusion, data date, and checks one partner or order. The same order is never counted twice on overlapping territories. It builds on the shared list filter engine and the product selection rules; today's four rule shapes (discount rule, ERP setup document, retro-bonus rule, discount grant) are migrated onto it step by step.

## Mechanics

Discount percent, total discount from the price list, fixed amount, fixed price, volume or threshold discount, Buy X Get Y or gift, bundle, free delivery, rebate. A promo code is an activation condition; personal, territory and segment are scope; a sale is a template. The catalogue, with the documents that carry each mechanic and its state, is [adr-010-mechanics.md](adr-010-mechanics.md); the volume or threshold ladder is a marketing mechanic of its own, not only a rebate scale.

Rebate parameters: the achievement metric is separate from the payout base (threshold 5 tonnes, 5% of money turnover). Metrics: volume, turnover, commitment fulfilment, growth, assortment, frequency, purchase structure, payment discipline. Accrual: percent of turnover, amount per unit, fixed, steps, combination. Two scale methods: the rate on the whole turnover (with revaluation of earlier accruals) and progressive. Boundaries, rounding, allocation of a money base to steps (an approved algorithm, never the average price), exclusions, returns and adjustments are defined; growth over a zero base needs its own policy; the growth base figure is fixed after the period ends (owner, 2026-12-15).

## Templates

Versioned settings approved by an authorized role; an ordinary manager never sees a DSL. A template stores: id, version, purpose, allowed documents and roles, required, hidden and locked fields, defaults, variable ranges, validation, compatibility, financial control level, test examples, publication status. Changing a template never changes an approved document. Catalog: temporary discount for a commitment, rebate for fulfilment, for volume, for growth, for assortment, for payment discipline, mass bonus program, volume promotion, gift for purchase, combined activity (allowed combinations only). The manager sees a short human description of the resulting terms before sending.

## Documents

| Document | When | Created by |
|---|---|---|
| SpecialCommercialTerms | Individual temporary price or discount | Manager |
| RebateAgreement | Reward of one partner for a result | Manager |
| RebateProgram | One program with per-participant accounting | Commercial department, marketer |
| MarketingActivity | Target initiative, one or more mechanics | Marketer, commercial department |
| RebateSettlement | Confirmation of a result for a period | System, finance |

Common fields: id, number, version (automatic); a name (generated, editable); responsible, initiator, position; a mandatory period; an explicit scope; at least one valid benefit rule; a short basis; financial control; inherited compatibility and limits; approval and audit. A draft may be incomplete; the server checks everything before approval. Every entity has a uuid, a human number from a sequence and a version (`docs/identifiers.md`).

**Special terms.** Partner; optional counterparties and contracts (checked against the partner); period; scope; benefit (extra discount, total discount from the price list, fixed price); a commitment by link, mandatory by default, with an exception only if the policy allows and a reason; consequences of non-fulfilment from the contract or policy (no renewal, stop for the future, contractual recalculation, none for a pure target); limits; an automatic cost estimate from history, the commitment and the current cost, shown as missing when data is missing. An internal plan is never a contractual commitment; no sanctions that the contract lacks. A new commitment is created in the existing contract interface and returned by link. The existing portal discount grant becomes the first form of this entity.

**Rebate agreement.** The manager picks a template and fills only the permitted variables; period, goods and participants are inherited from the commitment. Full model: participants (partner, counted counterparties, contract, legal recipient), goal (commitment or an allowed measurable criterion, optional plan), period (performance, settlement intervals, settlement term), scope, metric, reward, base (realizations or paid realizations, VAT, returns, exclusions, currencies, units), scale method, extra conditions, limits (maximum or an explicit absence), settlement (term, method, recipient per contract), economics (base, planned and maximum scenario), publication to the client. Economics is automatic; missing data is shown as uncertainty, never as zeros.

**Rebate program.** A separate registry and scenario on the same rebate model; no copy of an agreement per participant. Required settings: participant rules (fixed or dynamic, exclusions), joining (automatic, client confirmation, manager; contractual acceptance is never replaced by automatic joining), goals (single threshold, individual growth, a commitment, an agreed goal), base period and zero base, limits per participant and program, budget exhaustion policy, early exit. `ProgramParticipation`: partner, program version, fixed base and goal, commitment link, joining date, confirmation, status, progress. A segment change never takes away earned benefit.

**Self-service in the client portal (#485, #486).** The portal shows published programmes only: the partner's participations (steps, settlements, exit) until a year after the programme ends, and the running programmes its participant rules match. Any portal user of a counterparty of the partner acts for it (as with acceptance of terms); staff acting as the customer cannot. A rejoin is filed from the portal as a participation in approval, in the name of the partner's responsible manager (a client has no ERP id). A first joining is filed the same way (Work 6.46.0 made the earlier exit date optional; none is sent for a first joining), except for programmes that ask a goal per participant, which only a manager sets. The initiator is the partner's responsible manager unless that manager is a head (someone's direct manager), because Work skips the approver step of an initiator who holds it and the click would approve itself; for a head's partner the client is told to contact the manager. Owner-visible default: after a declined application the client waits 24 hours (`REAPPLY_TOO_SOON`, constant `REAPPLY_PAUSE_HOURS`).

**Marketing activity.** A common goal, audience, period and one or more mechanics; not for ordinary operative haggling. Sections: main, participants, mechanics, economics (baseline and target sales, profit, cost of benefits, budget, supplier or own funding), publication, approval, results (plan against fact). A baseline without the activity is an estimate, not proven. If an activity includes a mass rebate it reuses the rebate rules and participation, and one accrual has one source.

**Internal agreements (owner, 2026-12-14).** Not every rebate is shown to the client: an agreement or a program may stay internal, and mivend accrues and settles it all the same. Internal is the default; nothing about it appears in the client portal (registry, progress, hints in the order, available programs, settlements, notifications) until a manager publishes it.

**Counted and credited counterparties (owner, 2026-12-14).** Turnover may be counted on some counterparties of a partner and the bonus credited to another one of the same partner, possibly one with no trading point. No second partner is created for this. The agreement names the counted counterparties (its counterparty scope) and one recipient counterparty; the recipient belongs to the partner, need not be counted, is fixed with the approved version, is shown to the approver and finance, and is sent to the ERP with the settlement. Without a recipient that can be determined unambiguously a settlement is not transferred.

**Rebate settlement.** Created automatically at the end of the settlement period and checked by finance by policy: agreement, rule version, participant, commitment, period, actual metric, base, rate, corrections, amount settled earlier, recipient, method, status, ERP id. All source records are open for checking; a repeat run never double-accrues; an approved settlement is not edited, a correction is a linked operation. Potential, expected, reserved, confirmed, due, granted and corrected are distinguishable states, not one linear status. The transfer status to the ERP and the confirmation of settlement are mandatory; a sent request is not a payout.

### Settlement lines and returns after a payout

Owner decision (2026-12-15), issue #501. Implemented; the final rules follow, the operational detail is in `docs/rebate-settlement-lines.md`.

- **Lines at settlement time.** The breakdown by sale and product is built when the settlement for a period is calculated, not on every sale; accrual slices stay aggregates and remain the forecast. The lines add up to the settlement amount (sale, return, product, quantity, money base, VAT, sign, rebate share) and are part of the document that is approved, sent and posted.
- **One breakdown.** mivend allocates the rebate to lines by the agreement rules; the ERP and analytics take these lines and do not spread a total proportionally.
- **A return never keeps a paid rebate.** When settled goods are returned, their paid share is withheld, exactly once, also when the agreement has ended and no later settlement exists. Lowering the next settlement alone does not satisfy this.
- **A lost step is reclaimed in full (owner, 2026-12-15).** The period is recalculated without the returned goods and the whole difference from what was paid is withheld: below the first step that is the entire rebate of the period, not only the share of the returned goods.
- **Documents.** The withholding is a linked operation that names the original settlement and lines; a confirmed settlement is never edited. Its forming, approval and posting follow the same path as the settlement unless an ADR change says otherwise.

- **Grain of a line (owner, 2026-12-15).** A line is one ERP document (sale or return: `documentId`, `documentType`) plus one product, not a product per period: the ERP's duplicate control compares exactly that pair and the analytics service subtracts the bonus from gross profit per sale and return document. One settlement may reference many documents. The calculation still runs over the settlement period; only storage and transfer are per document and product.
- **Withholding form.** A negative settlement of kind `recovery`, linked to the original settlement and carrying its own lines, created once per original settlement and recalculation version; an open recovery with no later settlement still goes to the ERP.
- **Source of the lines.** The analytics service, `SalesLinesService.ListSalesLines` (contract v0.30.0 or higher): rows with documents, products and net amounts. A regular settlement waits (it is not created and the log says "waits") until the service answers, so the deployment depends on it.
- **Allocation.** The signed amount is spread by each line's share of the absolute net base, the remainder going to the largest line; the lines add up to the payable amount and follow an adjustment or a recalculation. A recovery is fixed: it is neither adjusted nor recalculated (`RECOVERY_FIXED`).
- **Recovery rule.** Only the latest confirmed regular settlement is recovered, from returns dated after its period end that name a realization between the agreement start and that period end. The period is recalculated from the stored net base minus those returns, with the scale and the limit; the whole difference from the signed sum of every settlement of the agreement is withheld. `settledBefore` of later settlements is that signed sum, recoveries included.
- **Contract.** The ERP event carries the lines in chunks of at most 2000 before the header (`ready` or `recovery`); event-contracts 0.125.0 is pinned. The sender rechecks `recipientLeftPartner` right before sending.

**Lifecycle.** Draft, check, approval (or approved within authority), active, suspended, ended; with return and rejection. Approval, validity, client acceptance and settlements are stored separately. Approval is not publication or legal acceptance. A significant change is a new edition and a new authority check; history is never rewritten; suspension or cancellation does not destroy rights already earned.

## Price waterfall, resolution and the trace

Per line: base price, special terms, marketing discount, operative discount, sale price, rebate reserve, effective revenue, cost, profit, effective margin (illustrative, not an approved order). Within a step the largest benefit wins; a markup never competes with a discount. The base of every percent, rounding, the allocation of an order-level discount to lines, contract prices, automatic benefits, the existing manual discount and accrued bonuses are fixed and deterministic. Three margin scenarios (without the rebate, expected, maximum); limits use the approved conservative one; the reserve counts in the order economics without changing the invoice amount. The economics is checked at approval and at order calculation with the current cost; a breach follows the policy (block or approval), never an arbitrary refusal of a contractual obligation; a floor or credit breach is still decided only by the approvals service, and a contract is not an exception.

Decision trace: for every priced line the rule id and version, the source, the base, the amount, the share per line, the candidates considered and why each lost or did not apply, and the financial context. It is written when the order is confirmed (idempotent by order uuid and version); pricing stays recalculable until then; a confirmed trace never changes. Diagnostics separate non-applicability (partner fits, territory fits, assortment fits, threshold 100 kg not reached: 82 kg, 18 left; conflict, budget exhausted, version not approved, no reliable metric) from data errors. The client never sees the cost, the internal margin, other clients' terms or commercial exclusions.

## Authority, budget and controls

Thresholds and approvers stay in the approvals service (decision tables in Work); mivend holds none and sends facts: the cost of the concession, margin scenarios, amount, brand and category, channel, territory, term, scope size. The existing limits and order approvals are reused; the common authority model is extended by position, area of responsibility (the head's reporting subtree, never a department or branch field; counterparty visibility keeps its own branch rules), brand, territory, channel, concession amount, term, scale and margin, with no bypass by splitting orders or terms. New approval types need a request body in the shared contract and rows in Work; self-approval is skipped by the service. A significant change is a new version and a new approval.

Limit types: rate cap, benefit cap per order, partner or period, total budget, number of applications, minimum margin; the behavior on exhaustion is chosen explicitly. Earned contractual bonuses are not cancelled by a budget excess (the budget is then a forecast, or the obligation has a contractual cap fixed in advance).

Every new control is a check with a policy row (subject, trigger, consequence) in `docs/checks-and-policies.md`. The existing floor checks (`manager.price-adjustment-floor`, the order-level floor) take the effective revenue after the reserve as input. A floor or credit breach is a hard ban decided only by the approvals service (owner rule 2026-11-30): no override, fail closed. A fill error blocks approval; a financial deviation blocks or goes to approval by policy; a recommendation never blocks; a draft is always saved.

## Execution and concurrency

Preview of a cart consumes no limit. A limited budget or limit is reserved when needed and fixed at order confirmation, atomically; fixation and every event are idempotent by order uuid and version; concurrent orders, cancellations and returns never double count or overdraw (a concurrent-writer test on real Postgres, `docs/concurrency.md`). Operations: cart preview, confirmation with a current check, limit reservation, release on cancellation, sale or return accounting, bonus calculation, confirmation and settlement. The recognition moment of turnover depends on the agreement. Stored: the source of the benefit, document or rule version, the base, the amount per line, reasons, the calculation id; for the bonus ledger the source realization, payment or return, the agreement version, period, participant, metric and money base; snapshots of essential inputs and policy versions. A revaluation of an accumulating bonus changes the reserve of past sales; corrections are stored, history is not rewritten.

## Interfaces

Navigation: one section "Commercial terms" in the manager portal: overview, special terms, rebates (agreements, programs, settlements, as one page with a registry switch if simpler), marketing activities; settings (templates, slices and metrics, compatibility, financial policy and limits, authority, calculation and publication parameters) for the allowed roles only; reuse the existing menu and do not change unrelated items. No section of operative adjustments (they are in orders). Overview counters and attention items (ending, margin deviations); registers with shared filters (status, period, partner, brand, territory, responsible), search, paging, only the permitted volume.

Creation: a "Create" button by rights; from the partner card the partner is prefilled, mass programs only from the registry (the card connects a partner to an existing program). Simple forms are one page; complex ones are meaningful sections; first the template, then only the needed fields; inherited values shown briefly; draft autosave if the infrastructure allows; changing the template keeps compatible fields and warns about the lost ones. Validation highlights the field, the reason and the fix, a summary with focus on the first error; the server repeats every check.

Partner card: a block in the existing card (no duplicate profile): counts, expected bonus (a forecast, labeled differently from the confirmed one), current terms with the commitment link, rebate progress (current and target step, missing volume), available programs (check, connect), activities, history and settlements. Several commitments are shown independently, never averaged. Editing a contract warns about related active terms and changes none.

Client portal: a visible bonus tool, not hidden reporting: progress, available programs, the nearest term; in the order the applicable promotions and what is missing to a public threshold. It shows the data date, period, progress, rate, expected amount, confirmed bonus and settlement history; never promises a payout before all conditions are met; shows the version and acceptance action where acceptance is required.

Order: the existing price adjustment UX stays; applied automatic benefits, their sources and the estimated bonus effect are shown to authorized managers ("explain the price", "why was another promotion not applied"). The reserve does not reduce the amount to pay until a settlement method is arranged. Both portals get one authoritative server result.

Roles are conditional and bound to the existing positions and authority matrix; access is checked on the server, including detail and aggregates: manager, sales head, marketer, commercial department, finance, settings administrator, client (own published terms only).

## Integrations

Work executes approvals (decision tables choose approvers; the discount calculation stays out of BPMN); an immutable version of the document, the financial snapshot and deviations are passed; return, rejection, approval and repeated events are idempotent. Analytics gives history, plan against fact and forecasts; for mandatory order checks the allowed delay and the authoritative source are defined and an analytics cache never unconditionally allows a limit excess. The ERP supplies realizations, payments, returns and the confirmation of settlement through the Integration Service; accounting documents stay in the ERP. Kafka is used where the event infrastructure fits, ClickHouse is for projections and is not the source of a transactional limit balance. Complex forms, tables and rule editors use the supported libraries of the current stack, no new library without a compatibility check.

## What exists and what changes

| Area | Today | Change |
|---|---|---|
| Calculation | one resolution for catalog, cart and order; max wins; order-level discounts through Vendure | keep one path; waterfall steps, trace, floor on effective revenue |
| Retro-bonus | ERP mirror, display only; the counterparty side narrows the rule, the product side is validated and stored, amount and quantity conditions are not matched against an order | RebateAgreement, RebateProgram, RebateSettlement; mirror removed after the last ERP program |
| Special terms | ERP setup documents (read-only), portal grants for a customer list | one entity with period, scope, commitment |
| Promotions | ERP promo rows approximated as percent | MarketingActivity with real mechanics, budget, plan against fact |
| Scope | four encodings | the shared scope and slice catalog |
| Commitments | on the contract; partner only in roll-ups | a partner-level commitment or a partner roll-up as the rebate goal: decide in stage 2 |
| Authority | in Work, sees the percent | extended facts; Work contract bump |
| Client portal | no programs or progress | programs, steps, progress, acceptance |

## Stages

1. **Foundation, all in the model.** Slice catalog and the shared scope with preview and per-criterion check; templates and the compatibility settings; the waterfall steps, the trace and the floor on effective revenue in the existing calculation; extended facts to Work; SpecialCommercialTerms with the commitment link; the section and registers skeleton; the data model of the rebate and the marketing activity.
2. **Individual rebates (priority, live from 2027-01-01).** Agreement by template over a commitment, progress, accrual slices with returns, approval, settlement and ERP reconciliation through the Integration Service, the partner card block, the client progress view, retirement of ERP programs. If time runs short the first programs use the simplest mechanics (volume and turnover, rate on the whole turnover).
3. **Mass programs.** Participants, joining, goals, base period, limits, the same accounting.
4. **Marketing activities.** Templates and the mechanics constructor, budgeting, publication, plan against fact, complex combinations.

## Acceptance criteria

A manager forms a typical rebate without a manual constructor; the commitment is chosen by link; an existing order discount is not duplicated; both portals calculate the same price; a non-applicability reason is explained; bonuses count in the margin check; a mass program needs no copies of documents; a calculation is reproducible and not duplicated by a repeated event; rights and versions are respected. Regression set: discount plus bonus, two overlapping territories, an order changed after approval, a segment change, reaching a threshold, a return after a calculation, budget exhaustion by concurrent orders, a repeated ERP message.

## Owner decisions (2026-12-14)

They replace open decision 1 below wherever the two differ.

1. **Commitments** are taken by the partner and distributed to counterparties and then contracts. For the same product scope, unit and period the children may add up to more than the parent (warning only), never to less; an under-distributed commitment cannot be put into effect. Parts are signed on the contracts of specific counterparties, the partner's fact covers all of them, and the screen shows the whole distribution (#498).
2. **Non-fulfilment consequence** of special terms is a stored note: a warning before the period end and the closing through the external work service, with the terms recorded; mivend applies nothing automatically (owner 2027-01-01, #491 closed as not to be automated).
3. **Early stop** of granted terms belongs to whoever holds the request right; author and reason are journaled, no notification for now.
4. **Special terms are partner-centric**: the partner is the main required choice; counterparty and contract are prefilled only when single or main.
5. **Markup** is a benefit kind too (#499).
6. The cost of a concession is shown for information from the analytics service.
   Status (#498, goal switch): done for item 1 on the rebate side. A rebate goal follows a partner commitment (link, target copied
   into the approved version) or a typed figure, never both; a contract commitment is no longer a goal source (`docs/rebate.md` "Goal").

7. **The marketer does not get the client base.** The director and the marketer build applicability scopes; the marketer only from attributes (branch, group with subgroups, territory, channel, price type, region, manager and the like), sees counts only (no names, sample, check of one client or frozen list) and holds no counterparty or partner read right. A condition for one specific client is filed only as special terms from the partner card by a manager.

## Owner decisions (2026-12-15)

1. **Growth rebate.** The formula and the source of the base are agreed in the agreement in advance; the base figure is fixed after the performance period ends, when returns and counterparty transfers are already counted.
2. **Turnover and growth together.** Two rebates of one partner that overlap in period and goods (for example turnover and growth on the same goods) are forbidden by default. Owner 2026-12-22: no approval lifts it, any overlap is refused (`docs/rebate-overlap.md`).
3. **Recipient left the partner.** The recipient is never replaced automatically. A settlement whose recipient is no longer a counterparty of the partner is not sent and shows the reason; the replacement is a new approval.
4. **Who prepares a settlement.** The manager of the partner first of all, and any superior head in the reporting hierarchy (sales head, supervisor), besides the existing roles. Who decides afterwards is configured inside the approvals service (participants and controllers), not by a special right in this system.
5. **Grain of settlement lines**: document plus product (see "Settlement lines and returns after a payout").

8. **The rebate reserve in the floor (owner, 2026-12-15).** The reserve is the maximum rebate the partner can still earn on the sale, taken at the highest step of the scale of every live agreement and program that covers the goods. The floor is the threshold: a price below it goes to the approvals service as it does today, and the request carries the structure: the purchase part, the maximum reserve (or the range from the current to the highest step) with a link to the rebate, and the discounts applied. Margin scenarios are not built for now; open decision 3 (cost source) is not needed for the floor, which already rests on the ERP purchase price. A partner without a live agreement has a zero reserve; an agreement whose scale cannot be read fails the check closed (approval), never a silent zero.

9. **The goal of a rebate agreement follows the partner (owner, 2026-12-15).** The goal is the partner commitment (#498) or a figure typed in the agreement when there is no commitment and the bonus is a motivation; never both. The contract commitment stops being a separate goal source: the contract and counterparty signing sits inside the partner commitment tree. The target is copied into the approved agreement version; a later change of the commitment needs a new version. The optional money cap of an agreement stays optional and is shown to the client when it is set in a published agreement; the steps of the scale, including the next one, are always shown.

10. **Legal documents of a rebate agreement, slice 1 (owner 2026-12-14; shapes decided in #484).** The signed supplementary agreement is a file of kind `supplementary-agreement` on the contract, bound to the agreement it was signed for (`subjectType`, `subjectUuid` on the contract file, so several agreements can use one contract). Assumptions: the covered contracts are explicit rows of the agreement, defaulting to the active customer contracts of the partner's linked counterparties and saved at filing; the "required signed document" rule is a row per object type and file kind with one pure evaluator for every object type (#492 reuses it), the control is the check `manager.signed-document-required` with default consequence `block`, run at filing and again when the approval arrives; the Work approval body is unchanged. Print forms (Annex 1, offset act) and the model gaps of the sample are later slices. Details: `docs/rebate.md` "Signed documents of an agreement".

## Owner decisions (2026-12-18): qualifying quantity

A threshold inside one order (ladder step by weight or amount, amount or weight discount rule, quantity tier) counts only the
secured quantity, not the ordered one. Ordering goods that are out of stock stays allowed: demand and shortage are recorded as today.

- **One core rule.** Every threshold evaluator takes the same qualifying lines: per line the smaller of the ordered and the
  secured quantity. No mechanic, document or screen calculates its own.
- **Secured quantity.** Before a reservation it is the free stock of the warehouses the order would reserve from; after the
  reservation it is the reserved quantity. Goods in transit or expected do not count.
- **Visibility.** The cart and the order show ordered, secured and missing to the next step; the "add more" hint offers only
  goods that are in stock.
- **Shortage on our side.** When the reserved goods are not shipped in full by our fault, the granted discount stays. When the
  client removes or reduces lines, the order is repriced. Holding warehouse or logistics staff accountable for a short
  shipment is an organisational matter outside mivend, which has no warehouse logistics.
- **No manual exception.** A manager cannot count missing goods towards a threshold.

Period rebates and commitments are unchanged: they already count shipped sales net of returns. Today the thresholds count the
ordered quantity; this section is not implemented yet.

## Owner decisions (2026-12-18, second set)

- **Stacking.** Where stacking is allowed, discounts apply one after another to the already reduced price in step order
  (10 % then 5 % gives 14.5 %); a cap bounds the total effective percent.
- **Secured quantity** is what the reservation can take: the warehouses of the servicing branch. A branch without a
  warehouse secures nothing, and such an order is stopped by the export-data check; the default stock location used by
  availability displays does not count.
- **A reached step** discounts the whole ordered line, including units not in stock.
- **Payment changes nothing.** A short first reservation reprices a paid order too.

## Owner decisions (2026-12-20)

- **Progressive scale (#484).** Each step's rate applies to its own part of the turnover; the total is spread over the
  sales lines in proportion to their amounts.
- **Exhausted activity budget (#487).** New orders no longer get the activity, orders already placed keep it, and the
  person responsible is notified.
- **Rejoining a programme (#486).** Only by a new application with a new approval, signed by whoever may join;
  progress is not restored.

## Owner decisions (2026-12-20, paid goods and overdue debt, #484)

- **A sale is paid** by the ERP's facts, counted per sale (not per order): where no explicit link says which payment
  closes which sale, the oldest debt is closed first, as the existing debt ageing already does.
- **Overdue debt at the end of a period:** the retro bonus is held until the debt is paid.
- **Closing a debt with the bonus** (offset, offset act) is not built now; it is a low-priority follow-up, likely through
  ERP debt adjustments or separate documents.

Choices made in implementing paid goods and the debt hold (#484), open to change by the owner: a partly paid sale counts
by its paid fraction; a return lowers the sale it names; a sale without a customer-contract ledger entry counts as unpaid;
the scale steps follow the paid turnover; growth keeps shipped turnover; the hold is checked live at approval time, not
stored at the period end, and an unreadable debt holds. Early exit: covered (an exit cuts the turnover at the exit date and the participants list shows the date). Details: `docs/rebate.md` "Paid base and overdue-debt hold".

## Owner decisions (recorded 2026-12-20: top-up and pages)

- **Difference on a repriced prepaid order** (#514): the order waits; collecting the difference is a separate
  low-priority task (#517), where a simpler way such as debt covered oldest first is to be considered.
- **Commercial terms pages** (2026-12-18, #479): the Authority page is removed, the setup is one tab under one menu
  entry; Slice catalogue and Applicability scope stay.

## Owner decisions (2026-12-23): below the floor for every commercial document

- **One setting on every document.** Special terms, a marketing activity, a rebate agreement and a rebate program each carry a "below the floor allowed" attribute. It is a setting of the document, not of a form: it is set in the document's own data and carried to the approver.
- **It changes the floor.** For the counterparties of such a document the floor does not reserve the highest rebate step, and a price under the floor is accepted without a separate approval per order. Without the attribute the floor reserves the highest step as before (2026-12-15).
- **The approver sees the consequences** before signing: the percent, the planned effect (`null` when it cannot be estimated, never zero) and who pays. The approval is one per document and counterparty set, never one per order.
- **Funding is information.** Own expense and the supplier's share are stated on the document (amounts or shares) and shown to the approver and in the results. They change no price and no accrual. Booking a supplier's share (a receivable in the ERP) stays undecided and unbuilt.
- **One approval per document, routed by the initiator (owner, 2026-12-23).** A below-the-floor request is one approval for the document and its list of counterparties, not one per counterparty and not one per order; the head of sales is found from the initiator (department up the tree, then the manager chain) and the initiator's visibility bounds the counterparties. Work's `price.below-floor` route stays: head of sales, purchaser, head of purchasing, director, always. Discount grants (special terms, activities) are moved to this rule; the limit of 20 counterparties goes with it.
- **Marketing activity is the container** (see "Marketing activity"): ladder, gift, bundle, rebate, the floor attribute and the funding all live in its settings; a rebate inside it reuses the rebate rules and one accrual keeps one source.
- **Funding on discount grants (#529, owner scope item 3+4).** Special terms and marketing activities carry the same two funding shares as rebates (information only, sum 100 when both are given). The approvals contract has no field for them on `discount.grant`, so they go into the first lines of the approver's justification text.
- Gap found 2026-12-23: `rebate_agreement.belowFloorAllowed` only reaches the approver; the floor ignores it, a rebate program has no such attribute, and funding is not stated on any document. Discount grants (special terms, activities) carry `allowsBelowFloor`, which only gates the per-order floor approval and does not lift the highest-step reserve either.

## Owner decisions (2026-12-20): volume and commitment fulfilment

- **Volume rebate.** Thresholds are kilograms net of returns; the weight reached picks the percent, which applies to the
  money of the same goods (the agreement scope). No separate money goal stands beside the kilogram scale.
- **Goods without a unit weight** are not counted, and the page shows that part was left out.
- **Commitment fulfilment.** The fact is the PAID purchases under the commitment itself (owner 2026-12-22: nothing is paid out to a client who has not paid; the commitment card counts shipped goods for its own purpose, the rebate does not); commitments in kilograms are allowed;
  nothing is paid below 100%; one rate, no over-fulfilment steps for now. The evaluation period follows best practice and
  is recorded here with its implementation.
- **Evaluation period (recorded with the implementation, #482).** The commitment's own period (or the contract term) is one
  evaluation window: the fact and its percent of the target are read over the whole period, with no interim payout steps.
  The daily follow-up against the linear plan only warns.
  Implemented (individual agreements, `docs/rebate.md` "Commitment fulfilment metric"): settled once, after the
  commitment's period ends (interval `end` only). Choices open to change: the condition is judged on paid purchases,
  like other scale steps; partner commitments in money or kilograms only (pieces are refused); the agreement takes no
  own goods or counterparty conditions.

- **Effect of an activity or agreement.** Statistics come from the analytics service; mivend keeps only simple basic
  figures, no large forecasting, planning or statistical calculations of its own. Where forecasting already exists,
  its core is reused.

Choices made in implementing the activity budget (#487), open to change by the owner:

- The budget counts the whole discount of the winning rule without VAT.
- An order that does not fit in the rest does not get the activity, and checkout is refused once so the customer confirms
  the new total.

## Owner decisions (2026-12-20): a paid order that became dearer

- **The order waits.** A prepayment order whose total grew above what was paid after its first stock reservation is not
  sent to the ERP or shipped. The client pays the difference or changes the order; a manager can also cancel it.
- **Payment delay.** A client with deferred payment simply owes the new total.
- **Same machinery.** The wait is the existing `order.prepayment-unpaid` send check; no second mechanism and no new
  payment flow.
- **Stock locations.** Secured stock comes from the branch's warehouses only: a branch without a warehouse cannot
  reserve, so the default location of the second set of 2026-12-18 is not counted.
- **Not possible yet.** No existing flow records a second payment on an already paid order, so "pays the difference" has
  no self-service path; the order is released by a change, an approval of the new total, or cancelled.
  Collecting the difference is #517.

## Choices made for template settings (#482), open to change by the owner

- **Financial control level** (`standard`, `enhanced`) stays a stored, versioned label of the template, shown on the template and in Setup. Nothing reads it into an approval or a check: what "enhanced" changes (an extra approver, a lower reserve threshold, a stricter floor) is the owner's decision, and the template cannot weaken a control that applies without it.
- **Compatibility per template** (`largest-benefit`, `stackable`) is the template's declared intent. Rebate overlap is forbidden outright (`docs/rebate-overlap.md`); the price compatibility policy applies to prices; a template value never overrides them.
- **Publishing** the ready draft templates is a data change on each environment made by an administrator with `ManageCommercialSettings`, never by a migration or a code default.

## Open decisions (a short note before the stage that uses each)

1. Decided (owner, 2026-12-12), superseded for the goal source by the decision of 2026-12-14 (a rebate goal follows a partner commitment or a typed figure): the contractual commitment stays on the contract and is entered once. A rebate agreement belongs to the partner and takes its goal from a partner commitment or from a figure entered in the agreement itself. Its fact is the sales of the counterparties that belonged to the partner on the sale date (the dated link); when a counterparty moves in the middle of a period, its later sales and commitments follow it to the new partner and its plans follow by the existing plan-transfer rule (a plan moves from the next period; a transfer inside a plan period goes through the approval task), not at once, earlier sales stay with the old one, and the manager is warned that the composition changed. The client under a counterparty sees its own contract commitments in full and, for a partner agreement, its own contribution and step without the figures of other counterparties.
2. Recognition of turnover: shipped net of returns without VAT, as commitments (recommended), payment only as a separate discipline condition.
3. (Not needed for the floor, see owner decision 8; only for a later margin display.) Cost source, VAT basis, margin denominator, supplier funding: the concept forbids a separate cost source; gross profit from analytics on sales, or cost from the ERP pricing, to be chosen.
4. Decided for the progressive scale (2026-12-20, below); open: revaluation for the whole-turnover scale.
5. The MVP template list; (budget policy decided 2026-12-20); freshness of metrics; the client right to see group-of-counterparties data; legal acceptance and settlement rules.
6. Migration of the four rule shapes onto the shared scope; the end of the ERP setup documents.
7. A contract change refused by the ERP (for example another counterparty, rejection `COUNTERPARTY_MISMATCH`) stays in mivend as the local value; nothing rolls it back to the value the ERP holds. Found in the contract command check; decide whether a refused version must be reverted or flagged.

Not verified: the decision tables in Work, the exact DTOs and navigation of the code, the claim that order-level discounts use exactly one Vendure promotion.

## New version of a rebate agreement (owner, 2026-12-21)

A successor agreement replaces the running one from a start at least 10 working days ahead. Turnover is counted per
version, with no carry-over. Details: `docs/rebate.md`.

## Owner decisions (2026-12-29): where the wide and the narrow go

- **Special terms are narrow.** A partner, then counterparties named by hand, tied to a commitment. There is no "all customers" option (#544): a company-wide discount is a marketing activity.
- **Rebates are narrow too.** An agreement or a mass program lists chosen partners or counterparties by hand; a program never means everybody.
- **A larger audience is a marketing activity**: it carries a budget, efficiency and a forecast. More than a handful of hand-picked clients is a marketing activity (the exact number is not decided).
- **The registers are separate** (special terms, rebates, marketing); a marketing mechanic is a registry row that special terms must not list.
- Work on any of these starts from the ADR and `docs/special-terms-and-marketing.md` (skill `commercial-terms-docs-first`), never from the code.

