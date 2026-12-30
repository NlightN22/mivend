import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const shopApiSchema: DocumentNode = gql`
    type DiscountTier {
        percent: Int!
        minWeightKg: Float
        minAmount: Int
    }

    enum TierMetric {
        WEIGHT
        AMOUNT
    }

    type TierProgress {
        facetName: String!
        metric: TierMetric!
        "Counts only the secured quantity (in stock or reserved)"
        current: Float!
        "The same metric over the ordered quantity"
        ordered: Float!
        "What the secured quantity lacks to the next threshold; null without one"
        missing: Float
        currentPercent: Int
        nextThreshold: Float
        nextPercent: Int
    }

    extend type ProductVariant {
        customerPrice: Int
        compareAtPrice: Int
        discountTiers: [DiscountTier!]!
        tierProgress: TierProgress
    }

    extend type OrderLine {
        compareAtPrice: Int
        "Part of the ordered quantity that is in stock or reserved"
        securedQuantity: Int
        tierProgress: TierProgress
    }
`;

export const adminApiSchema: DocumentNode = gql`
    type PriceEntry {
        id: ID!
        variantId: ID!
        priceTypeCode: String!
        price: Int!
    }

    type FloorPriceEntry {
        variantId: ID!
        price: Float!
    }

    type VariantPriceEntry {
        variantId: ID!
        price: Int!
    }

    input PriceEntryInput {
        variantId: ID!
        priceTypeCode: String!
        price: Int!
    }

    type DiscountRule {
        id: ID!
        erpId: String!
        "Null for a promo rule (issue #107) — those apply regardless of price type."
        priceTypeCode: String
        facetCode: String
        facetValueCode: String
        percent: Int!
        validFrom: DateTime!
        validTo: DateTime!
        minWeightKg: Float
        minAmount: Int
        "Promo-rule fields (issue #107) — null for a facet/priceType-threshold rule."
        triggerProductErpId: String
        triggerQuantity: Float
        giftProductErpId: String
        giftQuantity: Float
        operationKind: String
        benefitType: String!
        fixedPrice: Int
        currencyCode: String
    }

    input DiscountRuleInput {
        erpId: String!
        priceTypeCode: String!
        facetCode: String
        facetValueCode: String
        percent: Int!
        validFrom: DateTime!
        validTo: DateTime!
        minWeightKg: Float
        minAmount: Int
    }

    type PriceAdjustmentResult {
        decision: String!
    }

    "An unfinished request: any field may be missing; a value that could never be sent is refused."
    input DiscountGrantDraftInput {
        priceTypeCode: String
        facetCode: String
        facetValueCode: String
        percent: Int
        "Threshold steps instead of a flat percent; the percent is then the top step's."
        ladder: LadderScaleInput
        validFrom: DateTime
        validTo: DateTime
        justification: String
        supersedesDiscountRuleId: String
        counterpartyIds: [ID!]
        title: String
        allowsBelowFloor: Boolean
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        contractCommitmentId: ID
        commitmentExceptionReason: String
        "do_not_renew | stop | recalculate | target_only; a note for people, nothing runs on it"
        commitmentMissAction: String
        "none | own | customer-signed; required when special terms are sent"
        commitmentLevel: String
        "The chosen partner; named counterparties must be linked to it today."
        partnerId: ID
        "additional-discount (default) | final-discount | fixed-price"
        benefitType: String
        "Minor units per unit, for a fixed price."
        fixedPrice: Int
        currencyCode: String
        "Chosen products of a fixed price, instead of a product group."
        productIds: [ID!]
        "A published special terms template; needed to send as soon as one exists."
        templateUuid: String
    }

    input DiscountGrantInput {
        priceTypeCode: String!
        facetCode: String
        facetValueCode: String
        "Required unless the benefit is a fixed price."
        percent: Int
        "Threshold steps instead of a flat percent; the percent is then the top step's."
        ladder: LadderScaleInput
        validFrom: DateTime!
        validTo: DateTime!
        minWeightKg: Float
        minAmount: Int
        justification: String!
        # Links a renewal to the DiscountRule it extends — see docs/ai/manager-portal-concept.md
        # §4.1.1. This is the DiscountRule.erpId of the rule being renewed, e.g. a prior
        # "portal-<requestId>" value.
        supersedesDiscountRuleId: String
        # Omitted/empty = company-wide grant. Provided = the grant applies only to these
        # counterparties (DiscountGrant.scopeType = 'customer').
        counterpartyIds: [ID!]
        title: String
        allowsBelowFloor: Boolean
        fundingOwnPercent: Float
        fundingSupplierPercent: Float
        # ContractCommitment.id; its contract must belong to one of the counterparties.
        contractCommitmentId: ID
        # Replaces the commitment link when the policy lets the terms go without one.
        commitmentExceptionReason: String
        "do_not_renew | stop | recalculate | target_only; a note for people, nothing runs on it"
        commitmentMissAction: String
        "none | own | customer-signed; required when special terms are sent"
        commitmentLevel: String
        "The chosen partner; named counterparties must be linked to it today."
        partnerId: ID
        "additional-discount (default) | final-discount | fixed-price"
        benefitType: String
        "Minor units per unit, for a fixed price."
        fixedPrice: Int
        currencyCode: String
        "Chosen products of a fixed price, instead of a product group."
        productIds: [ID!]
        "A published special terms template; needed to send as soon as one exists."
        templateUuid: String
    }

    type DiscountGrantCounterparty {
        id: ID!
        legalName: String!
    }

    "take defaults to 50 and is capped at 200."
    input DiscountListOptions {
        take: Int
        skip: Int
    }

    type DiscountRuleList {
        items: [DiscountRule!]!
        totalItems: Int!
    }

    type ExpiringDiscountGrantList {
        items: [DiscountGrant!]!
        totalItems: Int!
    }

    type DiscountGrant {
        id: ID!
        discountRuleId: ID!
        scopeType: String!
        validTo: DateTime!
        counterparties: [DiscountGrantCounterparty!]!
    }

    type DiscountGrantForCustomer {
        id: ID!
        "Human-facing business number — see DiscountGrant.number's own doc comment (discount-grant.entity.ts)."
        number: String!
        createdAt: DateTime!
        facetValueCode: String
        percent: Int!
        benefitType: String!
        fixedPrice: Int
        currencyCode: String
        validTo: DateTime!
        scopeType: String!
        "active | expiring-soon | expired — computed server-side, see DiscountGrantService.computeGrantStatus."
        status: String!
    }

    type DiscountFacetValueOption {
        code: String!
        name: String!
    }

    type DiscountFacetOption {
        code: String!
        name: String!
        values: [DiscountFacetValueOption!]!
    }

    type CounterpartyDiscountCount {
        counterpartyId: ID!
        count: Int!
    }

    type DiscountGrantForCustomerList {
        items: [DiscountGrantForCustomer!]!
        totalItems: Int!
    }

    input DiscountGrantForCustomerListOptions {
        take: Int
        skip: Int
        "Substring match against the grant's own number (DiscountGrant.number)."
        search: String
        "active | expiring-soon | expired"
        status: String
    }

    type SpecialTermsPriceType {
        code: String!
        name: String!
    }

    extend type Query {
        "The price type of the customer's main contract; null when it has none or the customer is not visible."
        specialTermsPriceType(counterpartyId: ID!): SpecialTermsPriceType
        # Restricted to ReadConfidentialPriceTypes — see PriceAdjustmentResolver.
        floorPrice(variantId: ID!): Float
        floorPricesForVariants(variantIds: [ID!]!): [FloorPriceEntry!]!
        discountRules(priceTypeCode: String, options: DiscountListOptions): DiscountRuleList!
        "Top soonest-expiring grants plus the total count, so an alert is not sized by the whole set."
        expiringDiscountGrants(withinDays: Int!): ExpiringDiscountGrantList!
        # Only grants that actually apply to this counterparty (company-wide or scoped to it) —
        # see DiscountGrantService.findForCounterparty. Real server-side pagination — this list
        # accumulates over the customer's lifetime (nothing removes an expired grant), it is not
        # a genuinely bounded set.
        discountGrantsForCounterparty(
            counterpartyId: ID!
            options: DiscountGrantForCustomerListOptions
        ): DiscountGrantForCustomerList!
        # Active grant count per counterparty in one request; same filters as discountGrantsForCounterparty(status: active).
        activeDiscountCounts(counterpartyIds: [ID!]!): [CounterpartyDiscountCount!]!
        # Facets with their values in one lean query; the stock facets list hydrates every entity and stalls the server.
        discountFacetOptions: [DiscountFacetOption!]!
        priceTypeCodes: [String!]!
        # Batch lookup for the catalog list/detail pages; see PriceEntryAdminResolver.priceEntriesForVariants.
        priceEntriesForVariants(variantIds: [ID!]!, priceTypeCode: String!): [VariantPriceEntry!]!
        # Real server-side pagination + filtering for the /discounts registry (issue #39), one unified list.
        discountRegistryPage(options: DiscountRegistryListOptions): DiscountRegistryEntryList!
        "One registry row by id inside the caller's visible price types; null when it is not visible."
        discountRegistryEntry(id: ID!): DiscountRegistryEntry
    }

    extend type Mutation {
        """
        Prices the variant's whole product: the entry is keyed by the product ERP id, so every variant of that product gets the price.
        """
        upsertPriceEntry(variantId: ID!, priceTypeCode: String!, price: Int!): PriceEntry!
        bulkUpsertPriceEntries(entries: [PriceEntryInput!]!): Int!
        upsertDiscountRule(input: DiscountRuleInput!): DiscountRule!
        bulkUpsertDiscountRules(entries: [DiscountRuleInput!]!): Int!
        requestPriceAdjustment(
            orderId: ID!
            orderLineId: ID!
            requestedPrice: Int!
            justification: String
        ): PriceAdjustmentResult!
        # Standing policy discount — always requires approval, no direct-apply tier (see
        # DiscountGrantService).
        requestDiscountGrant(input: DiscountGrantInput!): DiscountGrantRequestResult!
        "Saves an unfinished request without sending it. id updates that draft; uuid (a new v4 per form) makes creating it repeatable."
        saveDiscountGrantDraft(
            id: ID
            uuid: String
            input: DiscountGrantDraftInput!
        ): DiscountGrantRequestResult!
        "Sends a draft for approval by the same rules as a new request; repeating it changes nothing."
        submitDiscountGrantDraft(id: ID!): DiscountGrantRequestResult!
    }
`;
