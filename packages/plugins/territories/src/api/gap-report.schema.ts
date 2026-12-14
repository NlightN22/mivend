import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const gapReportSchema: DocumentNode = gql`
    "An active partner with a controlled channel that has products no product territory serves for it, or sits in no territory of the channel."
    type PartnerProductGap {
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        channelId: ID!
        channelName: String!
        uncoveredProducts: Int!
        inTerritory: Boolean!
    }

    type PartnerProductGapList {
        items: [PartnerProductGap!]!
        totalItems: Int!
    }

    input PartnerProductGapFilterParameter {
        partnerNumber: StringOperators
        partnerName: StringOperators
        channelId: StringOperators
        uncovered: NumberOperators
        inTerritory: BooleanOperators
        _and: [PartnerProductGapFilterParameter!]
        _or: [PartnerProductGapFilterParameter!]
    }

    input PartnerProductGapSortParameter {
        partnerName: SortOrder
        uncovered: SortOrder
    }

    input PartnerProductGapListOptions {
        take: Int
        skip: Int
        filter: PartnerProductGapFilterParameter
        sort: PartnerProductGapSortParameter
    }

    "Two territories of one channel that hold the same partner and share products today; the partner is named."
    type TerritoryProductOverlap {
        territoryId: ID!
        territoryName: String!
        otherTerritoryId: ID!
        otherTerritoryName: String!
        channelId: ID!
        channelName: String!
        partners: Int!
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        products: Int!
    }

    type TerritoryProductOverlapList {
        items: [TerritoryProductOverlap!]!
        totalItems: Int!
    }

    input TerritoryProductOverlapFilterParameter {
        territoryName: StringOperators
        otherTerritoryName: StringOperators
        channelId: StringOperators
        products: NumberOperators
        partners: NumberOperators
        _and: [TerritoryProductOverlapFilterParameter!]
        _or: [TerritoryProductOverlapFilterParameter!]
    }

    input TerritoryProductOverlapSortParameter {
        territoryName: SortOrder
        products: SortOrder
        partners: SortOrder
    }

    input TerritoryProductOverlapListOptions {
        take: Int
        skip: Int
        filter: TerritoryProductOverlapFilterParameter
        sort: TerritoryProductOverlapSortParameter
    }

    extend type Query {
        "Partners with uncovered controlled products or no territory, inside the caller's team; a bounded page."
        partnerProductGaps(options: PartnerProductGapListOptions): PartnerProductGapList!
        "Territory pairs that hold one partner and share products, inside the caller's territory scope; a bounded page."
        territoryProductOverlaps(
            options: TerritoryProductOverlapListOptions
        ): TerritoryProductOverlapList!
    }
`;
