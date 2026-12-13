import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const partnerTerritorySchema: DocumentNode = gql`
    "A partner in a territory; additive next to the counterparty members, valid from validFrom up to, not including, validTo."
    type PartnerTerritoryMember {
        id: ID!
        uuid: String!
        partnerId: ID!
        "Null when the partner is outside the caller's partner scope."
        partnerNumber: String
        partnerName: String
        territoryId: ID!
        territoryName: String!
        channelId: ID!
        "primary or product, copied from the territory."
        kind: String!
        validFrom: String!
        validTo: String
    }

    type PartnerTerritoryMemberList {
        items: [PartnerTerritoryMember!]!
        totalItems: Int!
    }

    input PartnerTerritoryMemberListOptions {
        take: Int
        skip: Int
        "A calendar day YYYY-MM-DD; without it the members not ended yet."
        asOf: String
        includeClosed: Boolean
    }

    type PartnerTerritoryConflictTerritory {
        id: ID!
        name: String!
    }

    "A partner whose counterparties sit in different primary territories of one channel."
    type PartnerTerritoryConflict {
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        channelId: ID!
        channelName: String!
        territories: [PartnerTerritoryConflictTerritory!]!
        counterpartyCount: Int!
    }

    type PartnerTerritoryConflictList {
        items: [PartnerTerritoryConflict!]!
        totalItems: Int!
    }

    type PartnerTerritoryBackfillResult {
        dryRun: Boolean!
        day: String!
        scanned: Int!
        partnersToWrite: Int!
        membersToWrite: Int!
        alreadyPresent: Int!
        conflictPartners: Int!
        withoutOpenLink: Int!
        batches: Int!
        hasMore: Boolean!
        conflictSample: [ID!]!
    }

    extend type Query {
        "Partners of a territory the caller sees (ReadTerritories)."
        territoryPartnerMembers(
            territoryId: ID!
            options: PartnerTerritoryMemberListOptions
        ): PartnerTerritoryMemberList!
        "Territory memberships of one partner, only in the territories the caller sees (ReadTerritories)."
        partnerTerritoryMembers(
            partnerId: ID!
            options: PartnerTerritoryMemberListOptions
        ): PartnerTerritoryMemberList!
        "Partners spread over several primary territories of one channel; whole-company territory and partner scope (ReadTerritories)."
        partnerTerritoryConflicts(take: Int, skip: Int): PartnerTerritoryConflictList!
    }

    extend type Mutation {
        "Derives partner members from the open counterparty members; writes nothing in a dry run. Whole-company scope (EditTerritories)."
        backfillPartnerTerritoryMembers(dryRun: Boolean!): PartnerTerritoryBackfillResult!
    }
`;
