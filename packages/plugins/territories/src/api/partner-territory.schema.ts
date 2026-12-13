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

    "A counterparty behind a partner member."
    type PartnerMemberCounterparty {
        id: ID!
        erpId: String!
        name: String!
        inn: String
    }

    "A partner member of a territory with the counterparties behind it. The partner fields and the counts follow the caller's partner scope; a counterparty is listed only when the caller may read it as a counterparty (ReadCounterparty and the counterparty scope)."
    type TerritoryPartnerRow {
        id: ID!
        uuid: String!
        partnerId: ID!
        "Null when the partner is outside the caller's partner scope."
        partnerNumber: String
        partnerName: String
        territoryId: ID!
        territoryName: String!
        channelId: ID!
        kind: String!
        validFrom: String!
        validTo: String
        "Counterparties behind the partner that the caller may read; null when the partner is outside the caller's partner scope."
        visibleCounterpartyCount: Int
        "Counterparties behind the partner that the caller may not read; null when the partner is outside the caller's partner scope."
        hiddenCounterpartyCount: Int
        "The first 20 readable ones by name."
        counterparties: [PartnerMemberCounterparty!]!
    }

    type TerritoryPartnerRowList {
        items: [TerritoryPartnerRow!]!
        totalItems: Int!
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
        "Substring of the partner name or number, or of the name, ERP id or tax number of a readable counterparty behind it; only for partners inside the caller's partner scope."
        search: String
    }

    type PartnerTerritoryConflictTerritory {
        id: ID!
        name: String!
        "Counterparties of the partner that sit in this territory."
        counterpartyCount: Int!
    }

    type PartnerTerritoryMemberTerritory {
        id: ID!
        name: String!
    }

    "A partner whose counterparties sit in other primary territories of a channel than its partner member; they change territory at the read switch."
    type PartnerTerritoryConflict {
        partnerId: ID!
        partnerNumber: String!
        partnerName: String!
        channelId: ID!
        channelName: String!
        memberTerritory: PartnerTerritoryMemberTerritory!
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
        "Partners whose counterparties sat in several territories of one channel; each got the territory of its first counterparty."
        resolvedConflictPartners: Int!
        "A bounded sample of the resolved conflicts."
        resolvedConflicts: [PartnerTerritoryResolvedConflict!]!
        withoutOpenLink: Int!
        batches: Int!
        hasMore: Boolean!
    }

    type PartnerTerritoryResolvedConflict {
        partnerId: ID!
        channelId: ID!
        chosenTerritoryId: ID!
        movedCounterpartyCount: Int!
    }

    type TerritoryParityChannel {
        channelId: ID!
        channelName: String!
        "Stored counterparty members valid on the day."
        stored: Int!
        "Members derived from the partner link and the partner member."
        derived: Int!
        matching: Int!
        "Stored only: the counterparty has no partner on the day."
        noPartner: Int!
        "Stored only: the partner has no member in the channel."
        partnerHasNoTerritory: Int!
        "Stored only: the partner is in another territory of the channel."
        otherTerritory: Int!
        "Rows of both sides in the same territory that differ only by kind."
        kindDiffers: Int!
        "Derived only: no stored member."
        derivedOnly: Int!
    }

    type TerritoryParitySample {
        counterpartyId: ID!
        counterpartyErpId: String!
        channelId: ID!
        territoryId: ID!
        kind: String!
        "stored or derived: the side that holds the member."
        side: String!
        "no-partner, partner-has-no-territory, partner-in-other-territory, kind-differs or not-in-stored."
        reason: String!
    }

    type TerritoryParity {
        day: String!
        channels: [TerritoryParityChannel!]!
        sample: [TerritoryParitySample!]!
    }

    extend type Query {
        "Stored counterparty members against the view derived from the partners, per channel, with a bounded sample of differences; whole-company territory and partner scope (ReadTerritories)."
        territoryCutoverParity(asOf: String, take: Int): TerritoryParity!
        "Partners of a territory the caller sees (ReadTerritories)."
        territoryPartnerMembers(
            territoryId: ID!
            options: PartnerTerritoryMemberListOptions
        ): TerritoryPartnerRowList!
        "Territory memberships of one partner, only in the territories the caller sees (ReadTerritories)."
        partnerTerritoryMembers(
            partnerId: ID!
            options: PartnerTerritoryMemberListOptions
        ): PartnerTerritoryMemberList!
        "Partners with counterparties outside the partner member territory of a channel; whole-company territory and partner scope (ReadTerritories)."
        partnerTerritoryConflicts(take: Int, skip: Int): PartnerTerritoryConflictList!
    }

    extend type Mutation {
        "Derives partner members from the open counterparty members; writes nothing in a dry run. Whole-company scope (EditTerritories)."
        backfillPartnerTerritoryMembers(dryRun: Boolean!): PartnerTerritoryBackfillResult!
    }
`;
