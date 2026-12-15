import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const commercialScopeSchema: DocumentNode = gql`
    type ScopeSlice {
        key: String!
        nameKey: String!
        subject: String!
        context: String!
        valueType: String!
        unit: String
        operators: [String!]!
        source: String!
        access: String
        freshness: String!
        freshnessMaxAgeHours: Int
        missingMeaning: String!
        definitionVersion: Int!
    }

    input ScopeCriterionInput {
        sliceKey: String!
        operator: String!
        value: JSON
        exclude: Boolean
    }

    input ScopeGroupInput {
        operator: String!
        criteria: [ScopeCriterionInput!]!
        groups: [ScopeGroupInput!]
    }

    input SaveApplicabilityScopeInput {
        ownerType: String!
        ownerUuid: String!
        purpose: String
        subjectType: String!
        tree: ScopeGroupInput!
        expectedVersion: Int
    }

    type ScopeCriterionNode {
        sliceKey: String!
        operator: String!
        value: JSON
        exclude: Boolean!
    }

    type ScopeGroupNode {
        operator: String!
        criteria: [ScopeCriterionNode!]!
        groups: [ScopeGroupNode!]!
    }

    type ApplicabilityScope {
        uuid: String!
        ownerType: String!
        ownerUuid: String!
        purpose: String!
        subjectType: String!
        mode: String!
        frozenAt: DateTime
        frozenFromVersion: Int
        version: Int!
        tree: ScopeGroupNode!
    }

    type ScopeCriterionReport {
        sliceKey: String!
        operator: String!
        exclude: Boolean!
        "matched | not_matched | unknown"
        result: String!
        "A code the client translates"
        reason: String!
    }

    type ScopeSubjectEvaluation {
        subjectId: ID!
        label: String!
        result: String!
        criteria: [ScopeCriterionReport!]!
    }

    type ScopePreview {
        subjectType: String!
        total: Int!
        totalCapped: Boolean!
        cap: Int!
        dataDate: DateTime!
        staleSlices: [String!]!
        sample: [ScopeSubjectEvaluation!]!
        "True when counts and lists cover only the records the caller may see"
        limited: Boolean!
    }

    type ScopeCheck {
        subjectType: String!
        scopeVersion: Int
        mode: String
        dataDate: DateTime!
        result: String!
        evaluation: ScopeSubjectEvaluation!
        limited: Boolean!
    }

    type ScopeValueOption {
        id: String!
        label: String!
    }

    extend type Query {
        scopeSlices(context: String): [ScopeSlice!]!
        previewScope(subjectType: String!, tree: ScopeGroupInput!, skip: Int): ScopePreview!
        scopeRegionOptions(search: String!): [ScopeValueOption!]!
        scopeValueLabels(sliceKey: String!, ids: [String!]!): [ScopeValueOption!]!
        "Values of an attribute slice for a picker; directory names only, never a client or partner"
        scopeValueOptions(sliceKey: String!, search: String!): [ScopeValueOption!]!
        checkScope(subjectType: String!, tree: ScopeGroupInput!, subjectId: ID!): ScopeCheck!
        applicabilityScope(
            uuid: String
            ownerType: String
            ownerUuid: String
            purpose: String
        ): ApplicabilityScope
        checkApplicabilityScope(uuid: String!, subjectId: ID!): ScopeCheck!
    }

    extend type Mutation {
        saveApplicabilityScope(input: SaveApplicabilityScopeInput!): ApplicabilityScope!
        freezeApplicabilityScope(uuid: String!): ApplicabilityScope!
        unfreezeApplicabilityScope(uuid: String!): ApplicabilityScope!
    }

    extend input CreateMarketingActivityInput {
        "Who the activity is narrowed to (subject counterparty); needs ManageCommercialScope."
        applicability: ScopeGroupInput
    }
`;
