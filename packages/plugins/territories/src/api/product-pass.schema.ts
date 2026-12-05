import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const productPassSchema: DocumentNode = gql`
    "The last automatic rebuild of a channel's controlled range (status: ok, over_limit or failed)."
    type ProductControlRefreshState {
        channelId: ID!
        channelName: String!
        status: String!
        checkedAt: DateTime!
        "When the rebuild last changed the range; null if it never did."
        changedAt: DateTime
        "Products changed by that rebuild."
        changedProducts: Int!
    }

    "The size of the product uniqueness table as the background pass last counted it."
    type TerritoryProductSize {
        "All rows, closed history included."
        totalRows: Int!
        "Current and future pairs; only these count toward the per territory limit."
        countedPairs: Int!
        largestPairs: Int!
        pairsLimit: Int!
        "The largest territory; null for a caller who does not see every territory."
        largestTerritoryId: ID
        largestTerritoryName: String
        measuredAt: DateTime!
    }

    extend type Query {
        productControlRefreshStates: [ProductControlRefreshState!]!
        "Null until the first background pass."
        territoryProductSize: TerritoryProductSize
    }
`;
