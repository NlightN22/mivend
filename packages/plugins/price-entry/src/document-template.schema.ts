import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const documentTemplateSchema: DocumentNode = gql`
    "One step of a threshold ladder; the threshold is in kilograms or in minor currency units."
    type LadderStep {
        threshold: Float!
        percent: Int!
    }

    type LadderScale {
        "weight | amount"
        metric: String!
        "True: a document made from the template cannot change the steps."
        locked: Boolean
        steps: [LadderStep!]!
    }

    input LadderStepInput {
        threshold: Float!
        percent: Int!
    }

    input LadderScaleInput {
        "weight | amount"
        metric: String!
        locked: Boolean
        steps: [LadderStepInput!]!
    }

    "The published template version a document was made from."
    type DocumentTemplateRef {
        uuid: String!
        key: String!
        number: String
        version: Int!
        name: String
    }

    type DocumentTemplateFieldRule {
        field: String!
        presence: String!
        "Numbers are in major units."
        default: String
        min: Float
        max: Float
    }

    type DocumentTemplate {
        uuid: String!
        key: String!
        number: String
        version: Int!
        name: String
        purpose: String
        benefitTypes: [String!]!
        fieldRules: [DocumentTemplateFieldRule!]!
        "The default steps of the threshold mechanic."
        ladder: LadderScale
    }

    type DocumentTemplateOptions {
        "True when a document of this kind cannot be filed without a template."
        required: Boolean!
        "The published templates the caller may use."
        templates: [DocumentTemplate!]!
    }

    extend type Query {
        "documentKind: special-terms | marketing-activity"
        documentTemplateOptions(documentKind: String!): DocumentTemplateOptions!
    }
`;
