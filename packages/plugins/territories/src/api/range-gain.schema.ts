import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryRangeGainSchema: DocumentNode = gql`
    "Products the saved rules of a product territory give from the next plan period but its saved range does not hold."
    type TerritoryRangeGain {
        effectiveDate: String!
        productCount: Int!
        conflictCount: Int!
        conflicts: [TerritoryProductConflict!]!
        overProductsLimit: Boolean!
        overPairsLimit: Boolean!
        productsLimit: Int!
        pairsLimit: Int!
        "One page of the gained products; a search needs 3 characters."
        items: [TerritoryProductListItem!]!
        totalItems: Int!
    }

    type TerritoryRangeGainApplied {
        effectiveDate: String!
        productCount: Int!
    }

    extend type Query {
        territoryRangeGain(
            territoryId: ID!
            search: String
            skip: Int
            take: Int
        ): TerritoryRangeGain!
    }

    extend type Mutation {
        "Adds the gained products from the previewed day (EditTerritories, territory scope); refused when the day or the count changed."
        applyTerritoryRangeGain(
            territoryId: ID!
            effectiveDate: String!
            productCount: Int!
        ): TerritoryRangeGainApplied!
    }
`;
