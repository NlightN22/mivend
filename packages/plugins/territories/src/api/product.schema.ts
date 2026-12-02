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
        productIds: [ID!]
    }

    input TerritoryProductRuleFilterInput {
        collectionIds: [ID!]
        manufacturerIds: [ID!]
        properties: [[ID!]!]
        namePart: String
        productIds: [ID!]
    }

    input TerritoryProductRuleInput {
        "An excluding rule removes its products from the included ones."
        exclude: Boolean!
        filter: TerritoryProductRuleFilterInput!
        "Optional end day; open by default."
        validTo: String
    }

    type TerritoryProductRule {
        id: ID!
        uuid: String!
        territoryId: ID!
        exclude: Boolean!
        validFrom: String!
        validTo: String
        filter: TerritoryProductRuleFilter!
    }

    "Where one counterparty would hold products already held by another product territory."
    type TerritoryProductConflict {
        counterpartyId: ID!
        counterpartyErpId: String!
        otherTerritoryId: ID!
        otherTerritoryName: String!
        products: Int!
        "First and last day of the overlap, the last one empty when open."
        from: String!
        to: String
    }

    type TerritoryProductRulesPreview {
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

    extend type Query {
        "Current and future rules of a product territory; includeClosed adds the closed ones."
        territoryProductRules(territoryId: ID!, includeClosed: Boolean): [TerritoryProductRule!]!
        "Counts and conflicts of a rule set without saving anything (EditTerritories)."
        previewTerritoryProductRules(
            territoryId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): TerritoryProductRulesPreview!
        "Product overlaps the stored members and range would have with other product territories."
        territoryProductConflicts(territoryId: ID!): TerritoryProductConflictList!
    }

    extend type Mutation {
        "Closes the current rules on the day, opens the given ones and rebuilds the range and the slices; refused over a limit or on a product overlap."
        setTerritoryProductRules(
            territoryId: ID!
            rules: [TerritoryProductRuleInput!]!
            validFrom: String
        ): [TerritoryProductRule!]!
    }
`;
