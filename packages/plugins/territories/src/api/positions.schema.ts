import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

export const staffPositionSchema: DocumentNode = gql`
    "A unique staff position; territories and account owners are assigned to it, a person holds it from a date."
    type StaffPosition {
        id: ID!
        uuid: String!
        name: String!
        headAdministratorId: ID
        headName: String
        holderAdministratorId: ID
        holderName: String
        holderSince: String
        vacant: Boolean!
        "Active territories the position is responsible for today."
        territoryCount: Int!
    }

    type StaffPositionList {
        items: [StaffPosition!]!
        totalItems: Int!
    }

    input StaffPositionListOptions {
        take: Int
        skip: Int
        search: String
        onlyVacant: Boolean
    }

    input TerritoryVacancyFilterParameter {
        positionName: StringOperators
        headId: StringOperators
        _and: [TerritoryVacancyFilterParameter!]
        _or: [TerritoryVacancyFilterParameter!]
    }

    input TerritoryVacancyListOptions {
        take: Int
        skip: Int
        filter: TerritoryVacancyFilterParameter
    }

    "A vacant position that is responsible for active territories the caller sees."
    type TerritoryVacancy {
        positionId: ID!
        positionName: String!
        "Heads of the territories the position is responsible for."
        headNames: [String!]!
        "The day the last holder left; empty when nobody held it."
        vacantSince: String
        territoryCount: Int!
        "The first territories by name."
        territoryNames: [String!]!
    }

    type TerritoryVacancyList {
        items: [TerritoryVacancy!]!
        totalItems: Int!
    }

    extend type Query {
        "Positions of the caller's area, vacancies first (EditTerritories)."
        staffPositions(options: StaffPositionListOptions): StaffPositionList!
        "Worklist: vacant positions responsible for territories of the caller's subtree (ReadTerritories, not for a manager)."
        territoryVacancies(options: TerritoryVacancyListOptions): TerritoryVacancyList!
    }

    extend type Mutation {
        "A new vacant position reporting to the head (the caller by default)."
        createStaffPosition(name: String!, headAdministratorId: ID): StaffPosition!
        "Appoints the person from today; the previous holder leaves."
        setStaffPositionHolder(positionId: ID!, administratorId: ID!): StaffPosition!
        "Leaves the position vacant from today; its areas of responsibility stay with it."
        vacateStaffPosition(positionId: ID!): StaffPosition!
        "The position is responsible for the territory from today, whoever holds it."
        setTerritoryPosition(territoryId: ID!, positionId: ID!): TerritoryAssignee!
    }
`;
