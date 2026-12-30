# ADR-001: Partners, counterparties, sites and access

Date: 2026-12-09. Status: agreed at the conceptual level.

Basis: the agreed SPM discussion decisions and the original partner concept input. Logical entity names are not the approved physical schema.

## Context and decision

A partner is the unit of commercial relations; a counterparty is the unit of legal operations and settlements; a site is a physical facility or a registered location. A holding and a technical group of partners are excluded from the current model. A shared purchasing center is the ground for merging; independent centers are the ground for splitting. The ERP head counterparty and the tax id are candidates for checking, not automatic merge keys.

## Cardinalities and invariants

| Relation | Rule |
|---|---|
| Partner -> counterparties | At least one current |
| Counterparty -> partner | Exactly one current after migration |
| Partner -> sites | At least one |
| Site -> partners | 0..N |
| Site -> counterparties | 0..N |
| Counterparty -> contracts | 0..N; each contract belongs to one counterparty |
| Counterparty -> Vendure Customer | 0..N |
| Partner -> account owner | Exactly one effective staff position |

```mermaid
erDiagram
    PARTNER ||--|{ PARTNER_COUNTERPARTY : has
    COUNTERPARTY ||--o{ PARTNER_COUNTERPARTY : history
    PARTNER ||--|{ PARTNER_SITE : has
    SITE ||--o{ PARTNER_SITE : linked
    COUNTERPARTY ||--o{ COUNTERPARTY_SITE : uses
    SITE ||--o{ COUNTERPARTY_SITE : hosts
    COUNTERPARTY ||--o{ CONTRACT : owns
    COUNTERPARTY ||--o{ CUSTOMER_ACCESS : grants
    VENDURE_CUSTOMER ||--o{ CUSTOMER_ACCESS : receives
    VENDURE_CUSTOMER o|--o| VENDURE_USER : authentication
```

Check cardinalities of current links separately from the number of historical records. Creating a working partner with its first counterparty and site is atomic; removing the last current links is forbidden. Transfers, merges and splits carry an effective date, a right and an audit. Do not create fictitious tax ids. A standalone site is allowed for market surveys; an empty partner and a separate Lead are not needed in the current scope. Contacts are not logins.

## Attributes

Partner: UUID, number, name, status, relation type, segments, assignment references. Counterparty: ERP id with a namespace or a stable internal id, name, legal person type, mandatory tax id, registration code where applicable, legal address, details, status. The tax id is not unique across ERP records. Contract, prices and credit terms are not duplicated on the partner. Site: see ADR-002. A partner's main site or address does not define the geography of all its operations.

Vendure Customer is a technical e-commerce profile, User is authentication; the standard Customer-User link is one to one, and the User may be absent. Do not turn Customer into Partner. A counterparty may have many Customers. The manager interface shows a "Customer portal access" section with its participants, not yet another customer directory.

Orders carry the counterparty, the contract, the Customer and the destination site when known. Authorization is server-side for every counterparty, document, payment and order. Merging partners, group membership and sharing a site grant no additional rights. Distinguish contacts, logins and permissions. Check link activity and rights on every request; revoke access independently of commercial assignments. Do not treat a Vendure Channel and an analytical sales channel as automatically equivalent.

## Portal login needs a partner (#471)

A portal login (Vendure Customer linked by `customFields.counterpartyId`) is created, restored or bound only for a counterparty with a current partner: an open link whose partner is not retired. The server refuses it in every path (activation, bulk activation as the skip code `no_partner`, restoring a revoked login, binding an existing Customer to a counterparty); the check takes the partner link lock, so an unlink cannot finish while an activation that already saw the link is still running. Existing logins are grandfathered: nothing is deactivated, only new creation, activation and restore are refused. The partner population rules are unchanged, so a counterparty without a valid tax id and outside the wholesale group still gets no partner, and its portal activation stays blocked until staff create or assign one.

## Consequences and acceptance

One partner with several counterparties and users has one commercial card but isolated legal documents. A shared site gives no access to another counterparty. When no actual address exists, use the known legal address flagged as an unconfirmed location (ADR-002).

## Delivery site of an order (sales team input, 2026-12)

The sales team confirmed that an order for one counterparty is sometimes delivered to a site of another counterparty of the same partner; today the site is registered a second time under the other counterparty. The owner agreed on 2026-12-10 (source: sales team answers) that any site of the partner can be chosen in an order. The other points are proposed and not built:
- An order may pick any site of its partner (derived union, slice B), whichever counterparty the order is for.
- Receiving goods at the site of another counterparty needs a power of attorney and stamps of the ordering counterparty at that site; a missing power of attorney is the usual blocker. Future work: an order field for the basis and a check; the portal has a power of attorney record for contracts only.
- Credit and receivables control is already fixed in ADR-008 at the partner level (amount and term in days across all its counterparties); the site of another counterparty adds no separate control.
- The order card should let staff and customers set the actual delivery address from the sites and fill consignor and consignee separately; they may differ from the ordering counterparty.
- The ERP answer on carrying a site of another counterparty is still to be confirmed through the Integration Service.

## Owner decision (2026-12-18): the site of an order

Decided: an order may pick any site of its partner, for staff, acting mode and the client portal. A site that belongs to
another counterparty of the partner shows a warning and never blocks. No separate consignee or power-of-attorney field
is required to enable it. The ERP accepts a site of another counterparty on an order (confirmed 2026-12-18 by the
Integration Service from the ERP code, not tried live).
Tracked in #519.

Built (#519): `PartnerSiteService` (counterparty plugin) is the one rule: a site is selectable when it is the counterparty's
own, belongs to an active counterparty with an open link to the same partner, or is directly linked to that partner (the
partner site list). Staff see a sibling's site only when the counterparty is in their scope. Draft-order delivery, the
staff delivery edit, acting mode and the preferred site use it; queries `deliverySites` (manager) and `myDeliverySites`
(storefront) list own sites first and flag the others, which show a note and never block. A site of another partner stays
refused.
