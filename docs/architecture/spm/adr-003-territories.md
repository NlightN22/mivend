# ADR-003: Territories and responsibility

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Decision

One territory mechanism with two kinds of members and an independent product scope. Geography is not the territory of responsibility.

| Kind | Members | Product scope |
|---|---|---|
| Primary commercial | Partners | Remainder of the general assortment |
| Product commercial | Partners | Selected brands, categories, SKUs |
| General coverage | Sites | Remainder of the general assortment |
| Product coverage | Sites | Selected products |

One account owner per partner, inherited from the primary commercial territory; an individual dated assignment takes priority. Do not store conflicting independent copies of the effective owner. An assignment targets a unique staff position, not a job title; a vacancy keeps the area of responsibility and the head sees the execution gap. Sales owner and coverage owner are independent of the account owner. Auxiliary roles do not duplicate financial results.

## Mandatory overlap matrix

| Overlap of current assignments within one model | Allowed |
|---|---|
| One partner, one product, one market type/channel, two primary sales owners | No |
| One partner, non-overlapping products, different sales owners | Yes |
| One site, one product, one market type/channel, two coverage owners | No |
| One site, non-overlapping products, different coverage owners | Yes |
| A partner in a commercial territory, its site in a coverage territory | Yes |
| General scope and a dedicated product scope of the same kind | Yes, only after subtracting the dedicated scope from the general one |
| Two equal-priority dedicated sets with shared SKUs | No |
| One partner, two effective account owners | No |
| Primary and auxiliary participants | Yes, without double financial credit |
| The same scope in non-overlapping periods | Yes |

Market type and channel are considered when included in the model key; a missing restriction means all allowed values, not the absence of a conflict. Hierarchical territory aggregates are not additional assignments.

## Logical entities

- territory_model, territory_model_version: type and version of the structure, responsibility resolution rules.
- territory: stable identifier, name, hierarchy within a model version.
- territory_scope: restrictions of geography, channel, segment, product scope.
- territory_partner_membership and territory_site_membership: typed links and exceptions; not a universal entity_type/entity_id row without referential integrity.
- product_scope, product_scope_version: categories, brands, SKUs, inclusions/exclusions.
- sales_assignment: territory, position, role, scope, valid_from/to, basis, rules version.
- partner_owner_assignment: the partner's separate primary assignment.

Territory composition is derived from rules and explicitly assigned members; materialized projections are allowed for reading and checks. Do not keep two independent sources of truth. Distinguish direct assignments from automatically computed ones.

## Overlap resolution

Within one model and role the assignment is unambiguous for the combination partner/site x channel x atomic product scope x period. Overlaps of parent categories are checked after expanding product sets, not only by comparing ids. The primary scope "all products" means the remainder after dedicated brands. Explicit inclusion and exclusion have defined semantics. A conflict of equal-priority assignments blocks publishing the version. Gaps are recorded as unassigned, not hidden. Checks run transactionally under concurrent changes, use [from,to) intervals, database constraints where applicable and a service check for complex sets.

Do not materialize the Cartesian product of all partners and SKUs without need. Product scope versions fix the meaning of an assignment on a date. Provide base coverage control, an exceptions report and simulation of a new version before publishing.

## Example: a federal chain

One partner, one account owner, three counterparties, 42 sites: 12 in region-a, 25 in region-b, 5 in region-c. Local managers are responsible for sites, a dedicated brand manager for specific products. A sale of brand-a may be credited to the dedicated brand manager, while the relationship with the chain is led by the primary owner. A local site belongs to the coverage plan of its territory. Partner revenue includes all operations of all the chain's counterparties without double counting.

## Acceptance

Check conflicts on concurrent publishing, a category overlapping a brand, the remainder of the general assortment when the SKU set changes, a transfer in mid-month, a vacant position, a direct exclusion from inheritance. Provide manual, automatic and combined composition rules, preview, explicit inclusions/exclusions. One directory and one interface for all four scenarios.
