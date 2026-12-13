// SDL fragment composed in admin.schema.ts.
export const customerTotalSdl = `
    input CustomerPlanTotalPeriod {
        "First and last day (ISO dates)."
        from: String!
        to: String!
        "KPI code; only plans with its current definition (unit, fact source, slice sets) are added."
        metric: String!
        basis: SalesPlanBasis!
    }

    type CustomerPlanTotalPlan {
        planId: ID!
        number: String!
        periodStart: String!
        periodEnd: String!
        "Null for a draft: only approved amounts are shown."
        amount: Money
        "counted, draft, longer, partial, overlap, otherBasis or otherDefinition; only counted is added."
        state: String!
    }

    type CustomerPlanTotalPart {
        territoryId: ID!
        territoryName: String!
        "primary or product."
        territoryType: String!
        channelName: String!
        amount: Money
        "Months of the membership in the period with no counted plan (YYYY-MM)."
        uncoveredMonths: [String!]!
        plans: [CustomerPlanTotalPlan!]!
    }

    type CustomerPlanTotal {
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
        "Part of the customer belongs to a territory the caller may not see; nothing else is told about it."
        otherTerritory: Boolean!
        "Months with no counted primary plan; empty when no primary part is visible."
        uncoveredMonths: [String!]!
        parts: [CustomerPlanTotalPart!]!
    }

    type CustomerPlanTotalList {
        items: [CustomerPlanTotal!]!
        totalItems: Int!
        "Listed partners outside the caller's partner scope (shown without a name)."
        hiddenPartners: Int!
    }

    "Sums and numbers of customers (the flags count customers)."
    type CustomerPlanTotalSums {
        customers: Int!
        total: Money
        primaryAmount: Money
        productAmount: Money
        missingPrimary: Int!
        missingProduct: Int!
        draftOnly: Int!
        notAdded: Int!
        otherTerritory: Int!
    }

    type CustomerPlanTotalPerson {
        personErpId: String!
        name: String
    }

    type CustomerPlanTotalNode {
        "Null for the top of the whole company."
        personErpId: String
        name: String
        totals: CustomerPlanTotalSums!
    }

    type CustomerPlanTotalLevel {
        "From the top of what the caller sees down to the person."
        path: [CustomerPlanTotalPerson!]!
        node: CustomerPlanTotalNode!
        "Direct subordinates with customers, the largest total first."
        children: [CustomerPlanTotalNode!]!
        childCount: Int!
        directCustomers: Int!
    }

    input CustomerPlanTotalFilterParameter {
        partnerName: StringOperators
        total: NumberOperators
        missingPrimary: BooleanOperators
        missingProduct: BooleanOperators
        draftOnly: BooleanOperators
        notAdded: BooleanOperators
        otherTerritory: BooleanOperators
        _and: [CustomerPlanTotalFilterParameter!]
        _or: [CustomerPlanTotalFilterParameter!]
    }

    input CustomerPlanTotalSortParameter {
        partnerName: SortOrder
        total: SortOrder
    }

    input CustomerPlanTotalListOptions {
        take: Int
        skip: Int
        "Substring match against the customer name and ERP id."
        search: String
        "Only the customers placed on the person itself."
        directOnly: Boolean
        filter: CustomerPlanTotalFilterParameter
        sort: CustomerPlanTotalSortParameter
    }

    extend type Query {
        "Needs ReadTerritories and ReadSalesPlans; territory scope and reporting hierarchy."
        customerPlanTotalLevel(period: CustomerPlanTotalPeriod!, person: String, skip: Int, take: Int): CustomerPlanTotalLevel!
        customerPlanTotals(period: CustomerPlanTotalPeriod!, person: String, options: CustomerPlanTotalListOptions): CustomerPlanTotalList!
        "At most 200 customers; one with no visible part is left out."
        customerPlanTotalsFor(period: CustomerPlanTotalPeriod!, partnerIds: [ID!]!): [CustomerPlanTotal!]!
    }
`;
