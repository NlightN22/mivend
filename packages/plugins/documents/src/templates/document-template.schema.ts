import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const documentTemplateSchema: DocumentNode = gql`
    "A value a print fills into a template: kind is text or rows (rows build table rows, place it inside a table body)."
    type PrintTemplatePlaceholder {
        code: String!
        label: String!
        source: String!
        kind: String!
    }

    "State of the print template of one kind and language (ru or en); uploaded is false until a body exists."
    type PrintTemplate {
        kind: String!
        language: String!
        label: String!
        uploaded: Boolean!
        approved: Boolean!
        fileName: String
        bodySha256: String
        approvedByName: String
        approvedAt: DateTime
        uploadedByName: String
        uploadedAt: DateTime
        maxBytes: Int!
        placeholders: [PrintTemplatePlaceholder!]!
    }

    type PrintTemplateBody {
        kind: String!
        language: String!
        html: String!
        bodySha256: String!
    }

    extend type Query {
        "One entry per template kind and language (ru, en) of the code list."
        documentTemplates: [PrintTemplate!]!
        "The uploaded body for the editor and preview; language defaults to ru; TEMPLATE_NOT_FOUND when none."
        documentTemplateBody(kind: String!, language: String): PrintTemplateBody!
    }

    extend type Mutation {
        "Replaces the body of the kind and language and resets its approval; refusals carry TEMPLATE_* codes."
        uploadDocumentTemplate(kind: String!, file: Upload!, language: String): PrintTemplate!
        "Approves the stored body; bodySha256 pins the body the approver read (TEMPLATE_CHANGED when it moved)."
        approveDocumentTemplate(
            kind: String!
            bodySha256: String!
            language: String
        ): PrintTemplate!
    }
`;
