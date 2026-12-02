import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const positionRoleDefaultSdl: DocumentNode = gql`
    type PositionRoleRuleRef {
        id: ID!
        kind: String!
        positionErpId: String
        keyword: String
        roleCode: String!
        priority: Int!
    }

    "status is suggested, ambiguous (several rules of equal priority disagree) or none."
    type PositionRoleSuggestion {
        status: String!
        roleCode: String
        positionName: String
        rules: [PositionRoleRuleRef!]!
    }

    type PositionRoleRule {
        id: ID!
        kind: String!
        positionErpId: String
        positionName: String
        keyword: String
        roleCode: String!
        priority: Int!
        matchCount: Int!
        holderCount: Int!
    }

    type PositionRoleVote {
        roleCode: String!
        count: Int!
    }

    type PositionRoleExactProposal {
        positionErpId: String!
        name: String!
        roleCode: String!
        holderCount: Int!
        agreeCount: Int!
        currentRoleCode: String
    }

    type PositionRoleConflict {
        positionErpId: String!
        name: String!
        holderCount: Int!
        votes: [PositionRoleVote!]!
    }

    type PositionRoleKeywordProposal {
        keyword: String!
        roleCode: String!
        priority: Int!
        holderCount: Int!
        agreeCount: Int!
        matchCount: Int!
        ambiguousCount: Int!
    }

    type PositionRoleProposal {
        positions: [PositionRoleExactProposal!]!
        conflicts: [PositionRoleConflict!]!
        keywords: [PositionRoleKeywordProposal!]!
    }

    input PositionRoleRuleInput {
        id: ID
        kind: String!
        positionErpId: String
        keyword: String
        roleCode: String!
        priority: Int
    }

    extend type ErpUser {
        roleSuggestion: PositionRoleSuggestion
    }

    extend type Administrator {
        positionName: String
        roleSuggestion: PositionRoleSuggestion
    }

    extend type Query {
        positionRoleRules: [PositionRoleRule!]!
        positionRoleProposal: PositionRoleProposal!
        positionRoleSuggestionForName(name: String!): PositionRoleSuggestion!
    }

    extend type Mutation {
        setPositionRoleRule(input: PositionRoleRuleInput!): Boolean!
        deletePositionRoleRule(id: ID!): Boolean!
    }
`;
