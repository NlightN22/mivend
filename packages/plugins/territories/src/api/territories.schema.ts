import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const territoriesApiExtensions: DocumentNode = gql`
    "Dates are calendar days YYYY-MM-DD; a record is valid from validFrom up to, not including, validTo."
    type Territory {
        id: ID!
        uuid: String!
        code: String!
        name: String!
        departmentErpId: String!
        channel: String!
        status: String!
        currentAssigneeId: ID
        currentMemberCount: Int!
        canEdit: Boolean!
    }

    type TerritoryList {
        items: [Territory!]!
        totalItems: Int!
    }

    type TerritoryMember {
        id: ID!
        uuid: String!
        territoryId: ID!
        counterpartyId: ID!
        counterpartyErpId: String!
        counterpartyName: String!
        validFrom: String!
        validTo: String
    }

    type TerritoryMemberList {
        items: [TerritoryMember!]!
        totalItems: Int!
    }

    type TerritoryAssignee {
        id: ID!
        uuid: String!
        territoryId: ID!
        administratorId: ID!
        validFrom: String!
        validTo: String
    }

    type UnassignedCounterparty {
        id: ID!
        erpId: String!
        name: String!
    }

    type UnassignedCounterpartyList {
        items: [UnassignedCounterparty!]!
        totalItems: Int!
    }

    input TerritoryFilterParameter {
        code: StringOperators
        name: StringOperators
        departmentErpId: StringOperators
        channel: StringOperators
        status: StringOperators
        assigneeId: StringOperators
        createdAt: DateOperators
        _and: [TerritoryFilterParameter!]
        _or: [TerritoryFilterParameter!]
    }

    input TerritorySortParameter {
        code: SortOrder
        name: SortOrder
        channel: SortOrder
        status: SortOrder
        createdAt: SortOrder
    }

    input TerritoryListOptions {
        take: Int
        skip: Int
        search: String
        filter: TerritoryFilterParameter
        sort: TerritorySortParameter
    }

    input TerritoryMemberListOptions {
        take: Int
        skip: Int
        "Members valid on this day; without it the current ones."
        asOf: String
        includeClosed: Boolean
    }

    input CreateTerritoryInput {
        code: String!
        name: String!
        departmentErpId: String!
        channel: String!
        assigneeAdministratorId: ID
        validFrom: String
    }

    extend type Query {
        territories(options: TerritoryListOptions): TerritoryList!
        territory(id: ID!): Territory
        territoryMembers(
            territoryId: ID!
            options: TerritoryMemberListOptions
        ): TerritoryMemberList!
        territoryAssignees(territoryId: ID!): [TerritoryAssignee!]!
        counterpartiesWithoutTerritory(
            channel: String!
            take: Int
            skip: Int
        ): UnassignedCounterpartyList!
    }

    extend type Mutation {
        createTerritory(input: CreateTerritoryInput!): Territory!
        addTerritoryMembers(
            territoryId: ID!
            counterpartyIds: [ID!]!
            validFrom: String
        ): [TerritoryMember!]!
        closeTerritoryMembers(
            territoryId: ID!
            counterpartyIds: [ID!]!
            validTo: String
        ): [TerritoryMember!]!
        setTerritoryAssignee(
            territoryId: ID!
            administratorId: ID!
            validFrom: String
        ): TerritoryAssignee!
    }
`;
