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

    type PartnerTerritoryMemberTerritory {
        id: ID!
        name: String!
    }

    extend type Query {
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
    }
`;
