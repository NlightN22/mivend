# ADR-010 concept: pages and screens

Source: the owner's three-part concept of 2026-12-12 (business documents, rules and settings, portal interfaces and integrations), with text mockups. This file is the single reference for every session that builds a commercial terms screen; it is the owner's page concept, not an interpretation. The mockups are conditional: adapt them to the real navigation and ui-kit components. Numbers and names in them are placeholders (`partner-a`, `brand-a`, `region-a`). Where an owner decision made later differs from a mockup, the decision wins and is named in the screen's note.

## 1. Navigation (manager portal)

One section "Commercial terms" instead of scattered discount and marketing tools. No section for operative price adjustments: they stay in the orders.

```text
Sales
  Orders / Partners / Planning
  Commercial terms
    Overview
    Special terms
    Retro bonuses
      Bonus agreements
      Mass programs
      Bonus settlements
    Marketing activities
  Analytics
  Settings
    Commercial terms
      Mechanic templates
      Slices and metrics
      Compatibility
      Financial policy and limits
      Authority (existing settings)
      Calculation and publication parameters
```

Three menu levels are not required: "Retro bonuses" may be one page with a registry switch. Settlement and settings pages are for the matching roles only. Reuse the existing menu, do not change unrelated entries.

## 2. Overview and registries

```text
Commercial terms                                  [+ Create]
Active special terms 48 | Bonus agreements 126
Mass programs 4 | Marketing activities 7
Expected bonuses 1.84 M | To settle 320 K
Needs attention: 3 ending, 2 margin deviations
[Mine] [My unit] [All available]
```

Registry columns by document type:

- special terms: partner, scope, benefit, period, commitment, status, responsible;
- bonus agreements: partner, goal, fulfilment, rate, expected bonus, end, status;
- mass programs: name, audience, number of joined partners, budget, accruals, dates, status;
- marketing activities: name, goal, audience, mechanics, budget, dates, status;
- settlements: partner, period, source, base, amount, review and ERP status.

Common filters: status, period, partner, brand, territory, responsible; extra filters per type. Search, saved views when needed, sorting, paging, only the allowed volume of data. A user does not choose all filters before seeing a registry.

## 3. Creating documents

The "Create" button in a registry offers special terms, an individual bonus agreement, a mass bonus program and a marketing activity, by rights. In the partner card the partner is prefilled; mass programs are created from the common registry, and the card only joins a partner to an existing program.

Simple forms are one page; complex forms are sequential meaningful sections, not dozens of required tabs. Template first, then only the needed fields, extra settings on expand. Autosave of a draft where the infrastructure allows. Inherited values are shown briefly, refinable by rights.

Special terms form:

```text
Special terms - partner-a
Period: [01.01.2027] - [31.01.2027]
Counterparties: [All allowed by the contract]
Assortment: [brand-a / motor oils]
Territory: [All allowed product territories]
Benefit: [Additional discount] [2%]
Commitment: [COM-00418 - 2 000 kg for January]
If not met: [Do not extend]
Reason: [Higher monthly purchase]
+ Add a condition (optional)
Economics (automatic): cost of the concession 24 000
[Draft] [Approve / Send for approval]
```

Individual retro bonus, the main scenario (simple fill):

```text
New bonus agreement - partner-a
Template: [For meeting a contract commitment]
Commitment: [COM-00512 - brand-a - 5 000 kg - Q1]
Period: 01.01-31.03.2027 (from the commitment)
Counted goods and counterparties: from the commitment [Refine]
Bonus: [5] % of net turnover without VAT
Calculation: at the end of the quarter (from the template)
Recipient: [Counterparty under the contract]
[Advanced conditions >]
Economics: forecast / maximum bonus / margin / warnings
! Forecast: absolute profit falls by 10.7%
[Draft] [Approve / Send for approval]
```

Another template shows its own variables dynamically. Switching a template keeps compatible fields and warns about the values that would be lost. The complex constructor is for authorized roles only, not open by default to a manager.

Mass program:

```text
Bonus program: Growth of brand-a among service stations
Period: Q1 2027
Participants: B2B / service station / region-a; exclude federal clients
Preselection: 124 partners [View]
Joining: [After the client confirms]
Template: [Growth against a comparable period]
Goal: [+20%]   Reward: [2% of net turnover]
Base period: [Q1 2026]
Participant limit: 50 000; budget: 2 000 000
[Economics] [Publication] [Send for approval]
```

Marketing activity, card sections: Main / Participants / Mechanics / Economics / Publication / Approval / Results. Each section shows a short summary and its fill state; a simple template may put the first four on one page; a complex activity has local navigation inside the card, not a copy of the global menu. Results before launch say that there is no actual data.

```text
MA-2027-0012 - Spring promotion of brand-a
01.03-30.04.2027 | Goal: sales growth | Responsible: B2B marketer
Audience: service stations / B2B / region-a, exclude federal clients
Mechanic 1: brand-a oils, from 100 kg - 3%, from 300 kg - 5%
Mechanic 2: purchase growth >= 20% - retro bonus 2%
Compatibility: per the approved policy
Budget: 500 000 (supplier 300 000, own 200 000)
Planned extra profit: 280 000 (conditional forecast)
Publication: both portals
```

Validation:

```text
Partner *               [Not selected]
! The agreement participant is required.
Commitment *            [Not selected]
! Choose a contract commitment or an allowed criterion.
Rate                    [5%]
Warning: the margin at the maximum rate is below the norm.
[Save draft] [Send for approval - unavailable]
```

Highlight the exact field, explain the reason and the fix, show an error summary on submit and move focus to the first error. An incomplete draft can always be saved. A financial deviation is not a fill error: it goes to approval or is blocked by policy. The server repeats every check.

## 4. Partner card block

A block inside the existing partner card, not a second profile. The partner is the main commercial unit, the counterparty and the contract are the legal context.

```text
partner-a | B2B - region-a | 2 counterparties
Commercial terms                                  [+ Create]
Special terms 2 | Bonus agreements 1 | Mass programs 2
Expected bonus 163 800 (conditional forecast)

Active terms
  brand-a: extra discount 2% until 31.01.2027
  Commitment COM-00418: 2 000 kg for January [Open]

Retro bonuses
  brand-a - Q1 - current step rate 3%, target 5%
  4 200 / 5 000 kg  [########--] 84%
  To the next step: 800 kg
  [Agreement] [Commitment] [Breakdown]

Available programs
  Growth of brand-a among service stations - growth 20% - bonus 2%
  [Check terms] [Join]

Marketing activities
  Spring promotion of brand-a - planned

History and settlements [Open]
```

From the card: create special terms, an individual agreement, join a mass program, open the linked contract, commitment or plan, see current and past terms, the applicability diagnostics and the settlements. Never recreate an existing commitment; when none exists open the standard contract screen and return. Editing a contract warns about linked active terms and does not change them. Several commitments are shown independently, percentages of incomparable metrics are never averaged. A forecast and a confirmed bonus have different captions. Past terms are in a separate expandable block.

## 5. Client portal

Retro bonuses are a visible motivation tool, not a hidden report: brief progress, available programs and the nearest date on the home page or account; in the order, the suitable promotions and how much is missing to a public threshold.

```text
Your bonuses - brand-a - Q1 2027
Purchases: 4 200 kg of 5 000 kg                 [P]
[########--] 84%                                [P]
Current step: 3% | Next: 5% of suitable turnover
To the next step: 800 kg                        [P]
Settlement if it ended now: 81 900              [P]
At 5 000 kg and an average price of 650 per kg: 162 500   [P]
Conditions: no overdue payment on the settlement date
[Detailed terms] [Counted purchases]
```

`[P]` marks a line for the partner view only: by the owner decision of 2026-12-13 below, a counterparty of a partner never sees it, because it exposes the partner's turnover or the share of its other counterparties. The unmarked lines (step, rate, conditions, data date, settlements) are shown to every counterparty.

Do not promise a payout before all conditions are met. Show the data date, period, progress, rate, expected amount, confirmed bonus and settlement history. If the terms need acceptance, show the version, the text and the confirm action. Never show to a client: cost, margin, internal employee limits, other parties' terms. A counterparty sees only the allowed legal and partner context.

Owner decision of 2026-12-13 that narrows this mockup: a counterparty of a partner sees the partner's step and rate, never the partner's turnover, the goal percent, the next threshold or the distance to it, because each of them would reveal the share of the partner's other counterparties.

## 6. Order

Keep the existing price adjustment and approval UX. Add the applied automatic benefits, their sources and the calculated effect of bonuses for authorized managers.

```text
Order price before extra benefits              150 000
Special terms brand-a                           -3 000
Promotion                                        -2 000
Operative discount (existing operation)          -1 000
Total to pay                                   144 000
Reserve of the expected retro bonus              7 200 [service]
[Price breakdown] [Why was another promotion not applied?]
```

A retro bonus does not reduce the amount to pay until the agreed settlement method is done. When the order, the price or the circumstances change, recalculate the automatic benefits and check the approved manual discount with the existing mechanism. Both portals get one authoritative server result.

## 7. Settlement document

```text
RB-2027-00841 | Q1 2027 | Under review
Partner: partner-a | Agreement RA-2027-0012
Goal 5 000 kg | Actual 5 240 kg | Fulfilment 104.8%
Sales                          3 500 000
Returns                          -94 000
Excluded turnover                -60 000
Net base                       3 346 000
Rate 5%                          167 300
Settled before                         0
To grant                         167 300
[Breakdown of 47 sales] [Return] [Confirm]
```

## 8. Settings screens

Under Settings > Commercial terms: mechanic templates, slices and metrics, compatibility, financial policy and limits, authority (existing settings), calculation and publication parameters. The scope builder (who, where, what) with a preview:

```text
Applicability scope
Partners: [Segment = service station] AND [Channel = B2B]
Territories: [region-a] / [brand-a wholesale]
Assortment: [Brand brand-a] AND [Motor oils]
Exclusions: [Federal clients] [7 SKU]
Mode: [Dynamic / Fixed]
Preview: 124 partners / 86 SKU, data on the given date
[Participant list] [Goods list] [Check a partner or order]
```

## 9. Roles

| Role | Working abilities |
| --- | --- |
| Manager | existing order adjustment, special terms and bonuses by template for accessible partners |
| Head of sales | approval by authority, deviation control, review of subordinates |
| Marketer | mass programs, marketing activities, planning and publication within rights |
| Commercial unit | assessment of goals, terms, assortment, effectiveness |
| Finance unit | margin, budget, financial approvals and settlements |
| Settings administrator | catalog of templates, mechanics, policies and allowed parameters |
| Client | own published terms, progress, acceptance and settlement history |

Roles are conditional: bind them to the existing positions and the authority matrix; check access on the server, including detail and aggregates.

## 10. Acceptance criteria

A manager forms a typical retro bonus without the manual constructor; a contract commitment is chosen by link; an existing order discount is not duplicated; both portals compute the same price; the reason a rule did not apply is explainable; bonuses count in the margin check; a mass program needs no document copies; a settlement is reproducible and not duplicated on a repeat event; rights and versions hold.
