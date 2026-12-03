import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const productControlSchema: DocumentNode = gql`
    type ProductControlRule {
        id: ID!
        uuid: String!
        channelId: ID!
        exclude: Boolean!
        validFrom: String!
        validTo: String
        filter: TerritoryProductRuleFilter!
    }

    type ProductControlPreview {
        "Counted up to the limit plus one."
        effectiveProducts: Int!
        productsLimit: Int!
        overProductsLimit: Boolean!
        "Pairs of the visible controlled customers with a product no product territory serves today; null over the limit."
        uncoveredPairs: Float
    }

    "Numbers of the controlled product ranges over the caller's visible customers."
    type ProductControlSummary {
        controlledProducts: Float!
        controlledCustomers: Float!
        uncoveredPairs: Float!
        customersWithUncovered: Float!
    }

    type ProductUncoveredCustomer {
        counterpartyId: ID!
        counterpartyName: String!
        channelId: ID!
        channelName: String!
        uncoveredProducts: Int!
    }

    type ProductUncoveredCustomerList {
        items: [ProductUncoveredCustomer!]!
        totalItems: Int!
    }

    input ProductUncoveredFilterParameter {
        name: StringOperators
        channelId: StringOperators
        channelName: StringOperators
        uncovered: NumberOperators
        _and: [ProductUncoveredFilterParameter!]
        _or: [ProductUncoveredFilterParameter!]
    }

    input ProductUncoveredSortParameter {
        name: SortOrder
        uncovered: SortOrder
    }

    input ProductUncoveredListOptions {
        take: Int
        skip: Int
        "Part of the customer name, at least 3 characters."
        search: String
        filter: ProductUncoveredFilterParameter
        sort: ProductUncoveredSortParameter
    }

    extend type Query {
        "Current and future controlled range rules of a channel; includeClosed adds the closed ones."
        productControlRules(channelId: ID!, includeClosed: Boolean): [ProductControlRule!]!
        "Products and uncovered pairs of a draft controlled range, nothing saved (ManageSalesChannels)."
        previewProductControlRules(
            channelId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): ProductControlPreview!
        "One page (take at most 50) of the products of a draft controlled range (ManageSalesChannels)."
        previewProductControlList(
            channelId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
            search: String
            skip: Int
            take: Int
        ): TerritoryProductList!
        productControlSummary: ProductControlSummary!
        "Customers with the number of controlled products no product territory serves; a page of at most 50."
        productUncoveredCustomers(
            options: ProductUncoveredListOptions
        ): ProductUncoveredCustomerList!
        "The uncovered products of one controlled customer in a channel; a page of at most 50."
        productUncoveredProducts(
            counterpartyId: ID!
            channelId: ID!
            search: String
            skip: Int
            take: Int
        ): TerritoryProductList!
    }

    extend type Mutation {
        "Closes the current control rules of the channel on the day, opens the given ones and rebuilds the range."
        setProductControlRules(
            channelId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): [ProductControlRule!]!
    }
`;
