import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

// The LadderScale types come from price-entry's schema, which is composed earlier.
export const mechanismTemplateSchema: DocumentNode = gql`
    type MechanismTemplateFieldRule {
        field: String!
        presence: String!
        default: String
        min: Float
        max: Float
    }

    type MechanismTemplateVersion {
        uuid: String!
        version: Int!
        status: String!
        publishedAt: DateTime
        retiredAt: DateTime
    }

    type MechanismTemplate {
        uuid: String!
        key: String!
        number: String
        version: Int!
        publishedVersion: Int
        status: String!
        revision: Int!
        name: String
        nameKey: String
        purpose: String
        mechanics: [String!]!
        documentKinds: [String!]!
        allowedRoles: [String!]!
        fieldRules: [MechanismTemplateFieldRule!]!
        controlLevel: String!
        compatibility: String!
        metrics: [String!]!
        intervals: [String!]!
        goalKinds: [String!]!
        budgetPolicies: [String!]!
        joiningModes: [String!]!
        "The default steps of the threshold mechanic."
        ladder: LadderScale
        publishedAt: DateTime
        retiredAt: DateTime
        updatedAt: DateTime!
        versions: [MechanismTemplateVersion!]
    }

    type MechanismTemplateDocumentMechanics {
        documentKind: String!
        mechanics: [String!]!
    }

    type MechanismTemplateFieldDef {
        code: String!
        type: String!
        documentKinds: [String!]!
        mandatory: Boolean!
    }

    type MechanismTemplateRole {
        code: String!
        description: String!
    }

    type MechanismTemplateOptions {
        documentKinds: [String!]!
        mechanics: [String!]!
        documentMechanics: [MechanismTemplateDocumentMechanics!]!
        fields: [MechanismTemplateFieldDef!]!
        presences: [String!]!
        controlLevels: [String!]!
        compatibilities: [String!]!
        metrics: [String!]!
        calculatedMetrics: [String!]!
        intervals: [String!]!
        goalKinds: [String!]!
        budgetPolicies: [String!]!
        joiningModes: [String!]!
        roles: [MechanismTemplateRole!]!
    }

    input MechanismTemplateFieldRuleInput {
        field: String!
        presence: String!
        default: String
        min: Float
        max: Float
    }

    input MechanismTemplateInput {
        name: String
        purpose: String
        mechanics: [String!]!
        documentKinds: [String!]!
        allowedRoles: [String!]!
        fieldRules: [MechanismTemplateFieldRuleInput!]!
        controlLevel: String!
        compatibility: String!
        metrics: [String!]!
        intervals: [String!]!
        goalKinds: [String!]!
        budgetPolicies: [String!]!
        joiningModes: [String!]!
        ladder: LadderScaleInput
    }

    extend type Query {
        mechanismTemplates: [MechanismTemplate!]!
        mechanismTemplate(uuid: String!): MechanismTemplate
        mechanismTemplateOptions: MechanismTemplateOptions!
    }

    extend type Mutation {
        createMechanismTemplate(input: MechanismTemplateInput!): MechanismTemplate!
        updateMechanismTemplateDraft(
            uuid: String!
            expectedRevision: Int!
            input: MechanismTemplateInput!
        ): MechanismTemplate!
        publishMechanismTemplate(uuid: String!, expectedRevision: Int!): MechanismTemplate!
        createMechanismTemplateVersion(uuid: String!): MechanismTemplate!
        retireMechanismTemplate(uuid: String!): MechanismTemplate!
    }
`;
