import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryRangeGainSchema: DocumentNode = gql`
    "Products the saved rules of a product territory give from the next plan period but its saved range does not hold."
    type TerritoryRangeGain {
        effectiveDate: String!
        productCount: Int!
        "Names the exact gained set (products and periods); send it back to apply. Empty over a limit."
        confirmation: String!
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
        "Adds the gained products from the previewed day (EditTerritories, territory scope); refused when the day or the gained set changed."
        applyTerritoryRangeGain(
            territoryId: ID!
            effectiveDate: String!
            confirmation: String!
        ): TerritoryRangeGainApplied!
    }
`;
