import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoryViolationSchema: DocumentNode = gql`
    "A product coverage violation found by the detection run (type: overlap, lost, over_limit or gain; status: open or resolved)."
    type TerritoryProductViolation {
        id: ID!
        uuid: String!
        type: String!
        status: String!
        territoryId: ID!
        territoryName: String!
        otherTerritoryId: ID
        otherTerritoryName: String
        "The first counterparty of an overlap."
        counterpartyId: ID
        counterpartyErpId: String
        counterpartyName: String
        productCount: Int!
        detectedAt: String!
        resolvedAt: String
    }

    type TerritoryProductViolationList {
        items: [TerritoryProductViolation!]!
        totalItems: Int!
    }

    input TerritoryProductViolationFilterParameter {
        type: StringOperators
        status: StringOperators
        territoryId: StringOperators
        detectedAt: DateOperators
        _and: [TerritoryProductViolationFilterParameter!]
        _or: [TerritoryProductViolationFilterParameter!]
    }

    input TerritoryProductViolationSortParameter {
        detectedAt: SortOrder
        type: SortOrder
        productCount: SortOrder
    }

    input TerritoryProductViolationListOptions {
        take: Int
        skip: Int
        filter: TerritoryProductViolationFilterParameter
        sort: TerritoryProductViolationSortParameter
    }

    "Product coverage of the controlled counterparties; a pair is counterparty x channel x active product."
    type TerritoryProductCoverage {
        productTerritories: Int!
        openOverlap: Int!
        openLost: Int!
        openOverLimit: Int!
        openGain: Int!
        controlledCounterparties: Int!
        activeProducts: Int!
        pairs: Float!
        "Pairs with a product territory, or with a primary territory when no product territory holds the product."
        pairsWithOneTerritory: Float!
        pairsWithoutTerritory: Float!
        "Null when there are no pairs."
        coverageShare: Float
    }

    extend type Query {
        "Product coverage violations inside the caller's territory scope, newest first."
        territoryProductViolations(
            options: TerritoryProductViolationListOptions
        ): TerritoryProductViolationList!
        territoryProductCoverage: TerritoryProductCoverage!
    }

    extend type Mutation {
        "Runs the detection for one product territory now (EditTerritories, territory scope)."
        recheckTerritoryProductCoverage(territoryId: ID!): [TerritoryProductViolation!]!
    }
`;
