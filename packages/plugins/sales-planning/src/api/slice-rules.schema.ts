// SDL fragment composed in admin.schema.ts: product rules of product slice sets; rule filter and product list types are the territories ones.
export const sliceRulesSdl = `
    "A dated product rule of a product set; validTo is the first day it no longer applies."
    type SalesSliceRule {
        id: ID!
        uuid: String!
        setId: ID!
        exclude: Boolean!
        validFrom: String!
        validTo: String
        filter: TerritoryProductRuleFilter!
    }

    "Rules change on the first day of a month; earliestStart null = the first definition may start in any month."
    type SalesSliceRuleDates {
        earliestStart: String
        defaultStart: String!
    }

    type SalesSliceRulePreview {
        effectiveDate: String!
        "Products the draft rules match from the effective date on, counted up to productsCap plus one."
        matchedProducts: Int!
        productsCap: Int!
    }

    extend type Query {
        "Current and future rules of a product set; includeClosed adds the closed ones (the newest 2000)."
        salesSliceRules(setId: ID!, includeClosed: Boolean): [SalesSliceRule!]!
        "One page (take at most 50) of the products the saved rules match from today on; a search needs 3 characters."
        salesSliceProducts(setId: ID!, search: String, skip: Int, take: Int): TerritoryProductList!
        salesSliceRuleDates(setId: ID!): SalesSliceRuleDates!
        "Counts the products of a draft rule set, nothing saved."
        previewSalesSliceRules(
            setId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): SalesSliceRulePreview!
        "One page (take at most 50) of the products of a draft rule set."
        previewSalesSliceProductList(
            setId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
            search: String
            skip: Int
            take: Int
        ): TerritoryProductList!
    }

    extend type Mutation {
        "Closes the rules that count from the month start and opens the given ones; earlier months keep theirs."
        setSalesSliceRules(
            setId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): [SalesSliceRule!]!
    }
`;
