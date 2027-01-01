# ADR-002: Sites and classifiers

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Decision

Faceted classification instead of types that enumerate every combination of activity. All classifiers are managed, with stable codes, statuses and a history of assignments that affect calculations. Templates are an input convenience, not separate entity types.

| Site attribute | Rule |
|---|---|
| UUID, number | Automatic |
| Name | Optional; display name derived from the template and the address |
| Address / location description | Mandatory |
| Latitude, longitude | Mandatory; geocoding and manual correction |
| Physical facility type | Exactly one, mandatory |
| Activity kinds | At least one, multiple choice |
| Functions | Several, from the template |
| Industry | From the template, several allowed |
| Operating status | Mandatory |
| Address source | Mandatory |
| Confirmation of the actual location | Optional, unconfirmed by default |
| Contacts, phone, working hours, comment | Optional |
| Last verification | Date when verified |
| Links to partners and counterparties | Optional for a standalone site |

The address is not a unique key. Several facilities at one address are allowed; one site may be used by several parties. A change of legal entity does not create a new physical facility. A physical relocation is a new site with a historical link. A legal address is allowed for the initial mandatory site but is not proof of activity or delivery; unknown coordinates are not replaced by fictitious ones. For migration, unresolved addresses form a correction queue until the working invariant is enforced.

## Template examples

| Template | Type | Activity | Functions |
|---|---|---|---|
| Auto parts store | Commercial | Retail sale of parts | Trade, goods receipt |
| Oil-change service point | Commercial | Oil replacement | Service, consumption |
| Oil-change service point with a shop | Commercial | Oil replacement, retail trade | Service, trade, storage |
| Auto complex | Commercial | Repair, oil replacement, parts sale | Service, trade |
| Mining and processing facility | Industrial | Extraction, enrichment, processing | Production, consumption, storage |
| Warehouse | Logistics | Warehouse activity | Storage, distribution |

A template fills editable attributes; a new combination needs no schema change. Changing a template does not rewrite sites classified earlier.

## Shared dimensions

| Dimension | Semantics | Examples |
|---|---|---|
| market_type | Market type | B2B, B2C, B2G |
| sales_channel | Commercial way of selling | wholesale, retail, dealers, direct sales |
| customer_segment | Customer business type | service station, auto parts store, transport, industry |
| order_source | Order source | portal, manager, cash desk, API |
| product_category | Product category | oils, filters, parts |
| brand | Product brand | brand-a, brand-b |
| geography | Physical geography | region, city, district |
| organization | Seller organizational structure | company, branch, department |
| position | Staff position | territory manager |
| employee | Physical person | employee |
| partner / counterparty / site | Client model objects | identifiers |
| territory | Area of commercial responsibility | sales territory |
| period | Calendar | day, month, quarter, year |

B2B/B2C/B2G is the market type; the existing entity is renamed through a controlled migration. The channel (wholesale, own retail, dealers, ...) is determined at the operation level automatically and stored in the fact. Order source is portal, manager, cash desk, API. Vendure Channel is a technical concept, mapped explicitly. When a value cannot be determined, it is a diagnosable unknown value, never an arbitrary choice.

Partner segments are multiple. Initially a managed directory and assignments; later named groups by facets: industry, activity, format (chain / single point), scale, significance, market type. Non-overlapping reports need an explicit grouping (for example a primary segment); the final way of such grouping is not fixed as a mandatory field. Overlapping segments are not summed. Product categories are not customer segments.

## Acceptance

An oil-change service point with a shop needs no new classifier code; a mining and processing facility may have several activity kinds; one partner in several segments counts once in the grand total (a classification report rule, not a planning rule; planning counts follow the partner's one primary territory). An unconfirmed legal address does not give a fact of physical coverage.
