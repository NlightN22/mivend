// SDL fragment composed in admin.schema.ts.
export const frozenSdl = `
    "A customer of the composition a territory plan version froze, with the caller's visible lines of one metric."
    type SalesPlanFrozenCustomer {
        "The customer ERP id; the row key."
        id: ID!
        "Null when the customer is outside the caller's counterparty visibility."
        customerId: ID
        customerName: String
        "True for a member of the frozen territory composition, false for a customer added by a line."
        member: Boolean!
        "The customer line of the metric, null when there is none."
        lineId: ID
        amount: Money
        proposalAmount: Money
    }

    type SalesPlanFrozenCustomerList {
        items: [SalesPlanFrozenCustomer!]!
        totalItems: Int!
    }

    input SalesPlanFrozenCustomerFilterParameter {
        customer: GroupStringOperators
        "member or added."
        membership: StringOperators
        amount: NumberOperators
        _and: [SalesPlanFrozenCustomerFilterParameter!]
        _or: [SalesPlanFrozenCustomerFilterParameter!]
    }

    input SalesPlanFrozenCustomerSortParameter {
        customer: SortOrder
        amount: SortOrder
    }

    input SalesPlanFrozenCustomerListOptions {
        take: Int
        skip: Int
        "Substring match against the customer name."
        search: String
        filter: SalesPlanFrozenCustomerFilterParameter
        sort: SalesPlanFrozenCustomerSortParameter
    }

    "A (customer, product) pair a version froze as the range of a product territory."
    type SalesPlanFrozenPair {
        id: ID!
        customerErpId: String!
        customerId: ID
        customerName: String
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
        customer: GroupStringOperators
        productName: StringOperators
        productCode: StringOperators
        productTerritoryId: IDOperators
        validFrom: DateOperators
        _and: [SalesPlanFrozenPairFilterParameter!]
        _or: [SalesPlanFrozenPairFilterParameter!]
    }

    input SalesPlanFrozenPairSortParameter {
        customer: SortOrder
        productName: SortOrder
        validFrom: SortOrder
    }

    input SalesPlanFrozenPairListOptions {
        take: Int
        skip: Int
        "Substring match against the customer name, the product name and the product code."
        search: String
        filter: SalesPlanFrozenPairFilterParameter
        sort: SalesPlanFrozenPairSortParameter
    }

    extend type Query {
        "Customers of the frozen composition inside the caller's visible lines; empty for a plan without a territory."
        salesPlanFrozenCustomers(
            versionId: ID!
            metric: String!
            options: SalesPlanFrozenCustomerListOptions
        ): SalesPlanFrozenCustomerList!
        "Frozen (customer, product) pairs of product territories for the visible customers: the own range of a product plan, the carved-out part of a primary plan."
        salesPlanFrozenPairs(
            versionId: ID!
            options: SalesPlanFrozenPairListOptions
        ): SalesPlanFrozenPairList!
        "Fact rows of the named visible lines (at most 200)."
        salesPlanLineFacts(versionId: ID!, lineIds: [ID!]!): SalesPlanFact!
    }
`;
