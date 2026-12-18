import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryProductSchema: DocumentNode = gql`
    "A bounded product filter: every given condition must hold; the lists are OR inside, the properties are ANDed."
    type TerritoryProductRuleFilter {
        "Collection ids; a collection already holds the products of its subtree."
        collectionIds: [ID!]
        "Manufacturer ids (the brand)."
        manufacturerIds: [ID!]
        "One list per property: facet value ids, OR inside a list, AND between lists."
        properties: [[ID!]!]
        "Case-insensitive part of the product name, at least 3 characters."
        namePart: String
        "Typed characteristic conditions: several on one key are ORed, different keys ANDed."
        characteristics: [TerritoryTypedCharacteristic!]
        productIds: [ID!]
    }

    "A typed characteristic condition: text contains, an inclusive number range or a yes/no value."
    type TerritoryTypedCharacteristic {
        key: String!
        kind: String!
        contains: String
        min: Float
        max: Float
        value: Boolean
    }

    input TerritoryTypedCharacteristicInput {
        key: String!
        "text | number | boolean"
        kind: String!
        "text: case-insensitive part, 1 to 200 characters."
        contains: String
        "number: inclusive bounds, at least one."
        min: Float
        max: Float
        "boolean: required."
        value: Boolean
    }

    input TerritoryProductRuleFilterInput {
        collectionIds: [ID!]
        manufacturerIds: [ID!]
        properties: [[ID!]!]
        namePart: String
        characteristics: [TerritoryTypedCharacteristicInput!]
        productIds: [ID!]
    }

    input TerritoryProductRuleInput {
        "An excluding rule removes its products from the included ones."
        exclude: Boolean!
        filter: TerritoryProductRuleFilterInput!
        "Optional end day; open by default."
        validTo: String
        "Pins a published version of a product scope; then the filter stays empty and the rule does not exclude."
        productScopeUuid: String
        scopeVersion: Int
    }

    type TerritoryProductRule {
        id: ID!
        uuid: String!
        territoryId: ID!
        exclude: Boolean!
        validFrom: String!
        validTo: String
        filter: TerritoryProductRuleFilter!
        productScopeUuid: String
        scopeVersion: Int
    }

    "Where one counterparty would hold products already held by another product territory."
    type TerritoryProductConflict {
        counterpartyId: ID!
        counterpartyErpId: String!
        otherTerritoryId: ID!
        otherTerritoryName: String!
        counterpartyName: String!
        products: Int!
        "First and last day of the overlap, the last one empty when open."
        from: String!
        to: String
    }

    type TerritoryProductRulesPreview {
        "The day the rules would start: the next plan period."
        effectiveDate: String!
        "Counted up to the limit plus one."
        effectiveProducts: Int!
        "Member x product pairs, counted up to the limit plus one."
        pairs: Int!
        conflictCount: Int!
        productsLimit: Int!
        pairsLimit: Int!
        overProductsLimit: Boolean!
        overPairsLimit: Boolean!
        conflicts: [TerritoryProductConflict!]!
    }

    type TerritoryProductConflictList {
        items: [TerritoryProductConflict!]!
        totalItems: Int!
    }

    type TerritoryBrand {
        id: ID!
        name: String!
    }

    type TerritoryProductListItem {
        id: ID!
        name: String!
        code: String
        brandName: String
    }

    type TerritoryProductList {
        items: [TerritoryProductListItem!]!
        totalItems: Int!
    }

    extend type Query {
        "Brands a product rule can filter on: by ids (at most 200) or a name search; one page of at most 50."
        manufacturers(search: String, ids: [ID!], take: Int): [TerritoryBrand!]!
        "One page (take at most 50) of the effective products of a draft rule set; a search needs 3 characters (EditTerritories)."
        previewTerritoryProductList(
            territoryId: ID!
            rules: [TerritoryProductRuleInput!]!
            search: String
            skip: Int
            take: Int
        ): TerritoryProductList!
        "Current and future rules of a product territory; includeClosed adds the closed ones."
        territoryProductRules(territoryId: ID!, includeClosed: Boolean): [TerritoryProductRule!]!
        "Counts and conflicts of a rule set without saving anything (EditTerritories)."
        previewTerritoryProductRules(
            territoryId: ID!
            rules: [TerritoryProductRuleInput!]!
        ): TerritoryProductRulesPreview!
        "Product overlaps the stored members and range would have with other product territories."
        territoryProductConflicts(territoryId: ID!): TerritoryProductConflictList!
    }

    extend type Mutation {
        "Closes the current rules at the start of the next plan period, opens the given ones and rebuilds the range and the slices; refused over a limit or on a product overlap."
        setTerritoryProductRules(
            territoryId: ID!
            rules: [TerritoryProductRuleInput!]!
        ): [TerritoryProductRule!]!
    }
`;
