// SDL fragment composed in admin.schema.ts.
export const partnerTotalSdl = `
    input PartnerPlanTotalPeriod {
        "First and last day (ISO dates)."
        from: String!
        to: String!
        "KPI code; only plans with its current definition (unit, fact source, slice sets) are added."
        metric: String!
        basis: SalesPlanBasis!
    }

    type PartnerPlanTotalPlan {
        planId: ID!
        number: String!
        periodStart: String!
        periodEnd: String!
        "Null for a draft: only approved amounts are shown."
        amount: Money
        "counted, draft, longer, partial, overlap, otherBasis or otherDefinition; only counted is added."
        state: String!
    }

    type PartnerPlanTotalPart {
        territoryId: ID!
        territoryName: String!
        "primary or product."
        territoryType: String!
        channelName: String!
        amount: Money
        "Months of the membership in the period with no counted plan (YYYY-MM)."
        uncoveredMonths: [String!]!
        plans: [PartnerPlanTotalPlan!]!
    }

    type PartnerPlanTotal {
        partnerId: ID!
        "Null for a partner outside the caller's partner scope."
        partnerName: String
        partnerNumber: String
        "Sum of the counted plans of the visible parts; null when none is counted."
        total: Money
        primaryAmount: Money
        productAmount: Money
        missingPrimary: Boolean!
        missingProduct: Boolean!
        draftOnly: Boolean!
        notAdded: Boolean!
        "Part of the partner belongs to a territory the caller may not see; nothing else is told about it."
        otherTerritory: Boolean!
        "Months with no counted primary plan; empty when no primary part is visible."
        uncoveredMonths: [String!]!
        parts: [PartnerPlanTotalPart!]!
    }

    type PartnerPlanTotalList {
        items: [PartnerPlanTotal!]!
        totalItems: Int!
        "Listed partners outside the caller's partner scope (shown without a name)."
        hiddenPartners: Int!
    }

    "Sums and numbers of partners (the flags count partners)."
    type PartnerPlanTotalSums {
        partners: Int!
        total: Money
        primaryAmount: Money
        productAmount: Money
        missingPrimary: Int!
        missingProduct: Int!
        draftOnly: Int!
        notAdded: Int!
        otherTerritory: Int!
    }

    type PartnerPlanTotalPerson {
        personErpId: String!
        name: String
    }

    type PartnerPlanTotalNode {
        "Null for the top of the whole company."
        personErpId: String
        name: String
        totals: PartnerPlanTotalSums!
    }

    type PartnerPlanTotalLevel {
        "From the top of what the caller sees down to the person."
        path: [PartnerPlanTotalPerson!]!
        node: PartnerPlanTotalNode!
        "Direct subordinates with partners, the largest total first."
        children: [PartnerPlanTotalNode!]!
        childCount: Int!
        directPartners: Int!
    }

    input PartnerPlanTotalFilterParameter {
        partnerName: StringOperators
        total: NumberOperators
        missingPrimary: BooleanOperators
        missingProduct: BooleanOperators
        draftOnly: BooleanOperators
        notAdded: BooleanOperators
        otherTerritory: BooleanOperators
        _and: [PartnerPlanTotalFilterParameter!]
        _or: [PartnerPlanTotalFilterParameter!]
    }

    input PartnerPlanTotalSortParameter {
        partnerName: SortOrder
        total: SortOrder
    }

    input PartnerPlanTotalListOptions {
        take: Int
        skip: Int
        "Substring match against the partner name and number."
        search: String
        "Only the partners placed on the person itself."
        directOnly: Boolean
        filter: PartnerPlanTotalFilterParameter
        sort: PartnerPlanTotalSortParameter
    }

    extend type Query {
        "Needs ReadTerritories and ReadSalesPlans; territory scope and reporting hierarchy."
        partnerPlanTotalLevel(period: PartnerPlanTotalPeriod!, person: String, skip: Int, take: Int): PartnerPlanTotalLevel!
        partnerPlanTotals(period: PartnerPlanTotalPeriod!, person: String, options: PartnerPlanTotalListOptions): PartnerPlanTotalList!
        "At most 200 partners; one with no visible part is left out."
        partnerPlanTotalsFor(period: PartnerPlanTotalPeriod!, partnerIds: [ID!]!): [PartnerPlanTotal!]!
    }
`;
