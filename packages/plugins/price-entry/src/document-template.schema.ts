import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const documentTemplateSchema: DocumentNode = gql`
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
