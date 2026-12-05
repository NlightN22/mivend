// SDL fragment composed in admin.schema.ts.
export const coverageSdl = `
    "What is outside the approved plans covering today, over the visible active territories of one type."
    type TerritoryPlanCoverage {
        territories: Int!
        planned: Int!
        "Territories with no approved plan covering today."
        noPlan: Int!
        "Territories whose plan of today was cancelled and has no approved version since."
        cancelled: Int!
        "Territories with current members and no current assignee."
        withoutAssignee: Int!
        "Territories with at least one customer outside the plan."
        territoriesOutside: Int!
        "Primary: current members absent from the approved composition. Product: customers with a pair outside it."
        outsideCustomers: Int!
        "Product territories: current (customer, product) pairs absent from the frozen rows; 0 for primary."
        outsidePairs: Float!
    }

    type TerritoryPlanState {
        territoryId: ID!
        territoryName: String!
        channelId: ID!
        channelName: String!
        "planned, noPlan or cancelled."
        planState: String!
        members: Int!
        "assigned or none."
        assignee: String!
        "Null unless planned."
        outsideCustomers: Int
        outsidePairs: Int
    }

    type TerritoryPlanStateList {
        items: [TerritoryPlanState!]!
        totalItems: Int!
    }

    input TerritoryPlanStateFilterParameter {
        territoryName: StringOperators
        channelId: StringOperators
        planState: StringOperators
        assignee: StringOperators
        members: NumberOperators
        outsideCustomers: NumberOperators
        outsidePairs: NumberOperators
        _and: [TerritoryPlanStateFilterParameter!]
        _or: [TerritoryPlanStateFilterParameter!]
    }

    input TerritoryPlanStateSortParameter {
        territoryName: SortOrder
        members: SortOrder
        outsideCustomers: SortOrder
        outsidePairs: SortOrder
    }

    input TerritoryPlanStateListOptions {
        take: Int
        skip: Int
        "Substring match against the territory name."
        search: String
        filter: TerritoryPlanStateFilterParameter
        sort: TerritoryPlanStateSortParameter
    }

    type TerritoryOutsidePlanCustomer {
        territoryId: ID!
        territoryName: String!
        channelId: ID!
        channelName: String!
        counterpartyId: ID!
        counterpartyName: String!
        "ISO date the current membership started."
        since: String
        "Null for primary territories."
        outsidePairs: Int
    }

    type TerritoryOutsidePlanCustomerList {
        items: [TerritoryOutsidePlanCustomer!]!
        totalItems: Int!
    }

    input TerritoryOutsidePlanCustomerFilterParameter {
        counterpartyName: StringOperators
        territoryName: StringOperators
        channelId: StringOperators
        since: DateOperators
        outsidePairs: NumberOperators
        _and: [TerritoryOutsidePlanCustomerFilterParameter!]
        _or: [TerritoryOutsidePlanCustomerFilterParameter!]
    }

    input TerritoryOutsidePlanCustomerSortParameter {
        counterpartyName: SortOrder
        territoryName: SortOrder
        since: SortOrder
        outsidePairs: SortOrder
    }

    input TerritoryOutsidePlanCustomerListOptions {
        take: Int
        skip: Int
        "Substring match against the customer name and ERP id."
        search: String
        filter: TerritoryOutsidePlanCustomerFilterParameter
        sort: TerritoryOutsidePlanCustomerSortParameter
    }

    type TerritoryOutsidePlanProduct {
        id: ID!
        name: String!
        code: String
        brandName: String
    }

    type TerritoryOutsidePlanProductList {
        items: [TerritoryOutsidePlanProduct!]!
        totalItems: Int!
    }

    extend type Query {
        "type is primary or product. Needs ReadTerritories and ReadSalesPlans; territory scope."
        territoryPlanCoverage(type: String!): TerritoryPlanCoverage!
        territoryPlanStates(type: String!, options: TerritoryPlanStateListOptions): TerritoryPlanStateList!
        territoryOutsidePlanCustomers(
            type: String!
            options: TerritoryOutsidePlanCustomerListOptions
        ): TerritoryOutsidePlanCustomerList!
        "Products of one customer of a product territory outside its approved plan; a page of at most 50."
        territoryOutsidePlanProducts(
            territoryId: ID!
            counterpartyId: ID!
            search: String
            skip: Int
            take: Int
        ): TerritoryOutsidePlanProductList!
    }
`;
