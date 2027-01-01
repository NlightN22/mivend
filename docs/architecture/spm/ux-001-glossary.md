# UX-001: Common interface standard and glossary

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Agreed requirements

Hide the complexity of the architecture without simplifying the domain model. The main sales card is the partner, with counterparties, sites, customer portal access, owners, plans, sales and history inside. Financial operations stay on the counterparty. One territory directory: the assignment defines the member type and the allowed metrics; the product scope is an additional restriction. Site templates fill the classification automatically. For an owner show the source of inheritance. A manager does not create formulas and does not choose a technical Vendure Channel. Planning uses ready models, allowed dimensions, a preliminary allocation calculation and explicit discrepancies.

## Contextual help

A common component next to an entity name or an ambiguous field: an info icon, a short definition, extended help and a link to documentation; keyboard accessible and usable on mobile. One glossary instead of copying texts into components.

| Term | Short help |
|---|---|
| Partner | The unit managing commercial relations, combining one or more counterparties |
| Counterparty | The party with which documents are issued and settlements are kept |
| Site | A physical place of activity, delivery, sale or consumption |
| Portal user | An account with explicitly allowed access to a counterparty |
| Portal access | The right of a counterparty to sign in to the portal, held by a portal user; it needs a current partner |
| Commercial territory | Area of responsibility for sales to partners |
| Coverage territory | Area of responsibility for physical sites |
| Product territory | A territory with a restricted product scope |
| Market type | Whom we sell to: B2B, B2C, B2G |
| Sales segment | The kind of buyer or trade the territory serves (for example business, retail, wholesale) |
| Segment | A group of customers by business characteristics |
| Metric | An approved way of calculating a result |
| Dimension | A cut of analysis or planning |
| Target | The metric value to be reached in a period |
| KPI | The rule for evaluating target achievement |
| Active base | Unique active objects of the chosen type by the approved method |
| Potential | An estimate of achievable volume, not a fact and not a target |

Use mature libraries for complex tables, virtualization, calendars, geocoding, charts and forms. Concrete layouts, libraries, navigation and visual states are the next separate stage.
