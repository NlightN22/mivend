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
        "Territories with at least one partner outside the plan."
        territoriesOutside: Int!
        "Primary: current members absent from the approved composition. Product: partners with a pair outside it."
        outsidePartners: Int!
        "Of the outside partners, those outside the caller's partner scope (listed without a name)."
        hiddenPartners: Int!
        "Product territories: current (partner, product) pairs absent from the frozen rows; 0 for primary."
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
        outsidePartners: Int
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
        outsidePartners: NumberOperators
        outsidePairs: NumberOperators
        _and: [TerritoryPlanStateFilterParameter!]
        _or: [TerritoryPlanStateFilterParameter!]
    }

    input TerritoryPlanStateSortParameter {
        territoryName: SortOrder
        members: SortOrder
        outsidePartners: SortOrder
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

    type TerritoryOutsidePlanPartner {
        territoryId: ID!
        territoryName: String!
        channelId: ID!
        channelName: String!
        "Null for a partner outside the caller's partner scope."
        partnerId: ID
        partnerName: String
        partnerNumber: String
        "ISO date the current membership started."
        since: String
        "Null for primary territories."
        outsidePairs: Int
    }

    type TerritoryOutsidePlanPartnerList {
        items: [TerritoryOutsidePlanPartner!]!
        totalItems: Int!
        "Partners of the whole list outside the caller's partner scope."
        hiddenPartners: Int!
    }

    input TerritoryOutsidePlanPartnerFilterParameter {
        partnerName: StringOperators
        territoryName: StringOperators
        channelId: StringOperators
        since: DateOperators
        outsidePairs: NumberOperators
        _and: [TerritoryOutsidePlanPartnerFilterParameter!]
        _or: [TerritoryOutsidePlanPartnerFilterParameter!]
    }

    input TerritoryOutsidePlanPartnerSortParameter {
        partnerName: SortOrder
        territoryName: SortOrder
        since: SortOrder
        outsidePairs: SortOrder
    }

    input TerritoryOutsidePlanPartnerListOptions {
        take: Int
        skip: Int
        "Substring match against the partner name and number."
        search: String
        filter: TerritoryOutsidePlanPartnerFilterParameter
        sort: TerritoryOutsidePlanPartnerSortParameter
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
        territoryOutsidePlanPartners(
            type: String!
            options: TerritoryOutsidePlanPartnerListOptions
        ): TerritoryOutsidePlanPartnerList!
        "Products of one partner of a product territory outside its approved plan; a page of at most 50."
        territoryOutsidePlanProducts(
            territoryId: ID!
            partnerId: ID!
            search: String
            skip: Int
            take: Int
        ): TerritoryOutsidePlanProductList!
    }
`;
