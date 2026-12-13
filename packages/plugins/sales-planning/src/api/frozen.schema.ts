// SDL fragment composed in admin.schema.ts.
export const frozenSdl = `
    "A partner of the composition a territory plan version froze, with the caller's visible lines of one metric."
    type SalesPlanFrozenPartner {
        "The partner uuid; the row key."
        id: ID!
        "Null when the partner is outside the caller's partner scope."
        partnerId: ID
        partnerNumber: String
        partnerName: String
        "True for a member of the frozen territory composition, false for a partner added by a line."
        member: Boolean!
        "The partner line of the metric, null when there is none."
        lineId: ID
        amount: Money
        proposalAmount: Money
    }

    type SalesPlanFrozenPartnerList {
        items: [SalesPlanFrozenPartner!]!
        totalItems: Int!
        "Listed partners outside the caller's partner scope (shown without a name)."
        hiddenPartners: Int!
    }

    input SalesPlanFrozenPartnerFilterParameter {
        "By partner id; a partner outside the caller's partner scope never matches."
        partnerId: IDOperators
        "member or added."
        membership: StringOperators
        amount: NumberOperators
        _and: [SalesPlanFrozenPartnerFilterParameter!]
        _or: [SalesPlanFrozenPartnerFilterParameter!]
    }

    input SalesPlanFrozenPartnerSortParameter {
        partner: SortOrder
        amount: SortOrder
    }

    input SalesPlanFrozenPartnerListOptions {
        take: Int
        skip: Int
        "Substring match against the partner name."
        search: String
        filter: SalesPlanFrozenPartnerFilterParameter
        sort: SalesPlanFrozenPartnerSortParameter
    }

    "A (partner, product) pair a version froze as the range of a product territory."
    type SalesPlanFrozenPair {
        id: ID!
        partnerUuid: String!
        partnerId: ID
        partnerNumber: String
        partnerName: String
        productErpId: String!
        productName: String
        productCode: String
        productTerritoryId: ID!
        productTerritoryName: String
        "ISO date."
        validFrom: String!
        "ISO date of the last day, null while open."
        validTo: String
    }

    type SalesPlanFrozenTerritory {
        id: ID!
        name: String!
    }

    type SalesPlanFrozenPairList {
        "primary or product; null when the plan has no frozen composition."
        territoryType: String
        items: [SalesPlanFrozenPair!]!
        totalItems: Int!
        "The product territories among the visible pairs, for the filter."
        productTerritories: [SalesPlanFrozenTerritory!]!
    }

    input SalesPlanFrozenPairFilterParameter {
        "By partner id; a partner outside the caller's partner scope never matches."
        partnerId: IDOperators
        productName: StringOperators
        productCode: StringOperators
        productTerritoryId: IDOperators
        validFrom: DateOperators
        _and: [SalesPlanFrozenPairFilterParameter!]
        _or: [SalesPlanFrozenPairFilterParameter!]
    }

    input SalesPlanFrozenPairSortParameter {
        partner: SortOrder
        productName: SortOrder
        validFrom: SortOrder
    }

    input SalesPlanFrozenPairListOptions {
        take: Int
        skip: Int
        "Substring match against the partner name, the product name and the product code."
        search: String
        filter: SalesPlanFrozenPairFilterParameter
        sort: SalesPlanFrozenPairSortParameter
    }

    extend type Query {
        "Partners of the frozen composition inside the caller's visible lines; empty for a plan without a territory."
        salesPlanFrozenPartners(
            versionId: ID!
            metric: String!
            options: SalesPlanFrozenPartnerListOptions
        ): SalesPlanFrozenPartnerList!
        "Frozen (partner, product) pairs of product territories for the visible partners: the own range of a product plan, the carved-out part of a primary plan."
        salesPlanFrozenPairs(
            versionId: ID!
            options: SalesPlanFrozenPairListOptions
        ): SalesPlanFrozenPairList!
        "Fact rows of the named visible lines (at most 200)."
        salesPlanLineFacts(versionId: ID!, lineIds: [ID!]!): SalesPlanFact!
    }
`;
