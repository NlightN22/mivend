import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const specialTermsSignedPaperSchema: DocumentNode = gql`
    type SpecialTermsSignedPaperFile {
        uuid: String!
        kind: String!
        fileName: String!
        downloadUrl: String!
    }

    "The signed paper of a customer-signed commitment on the contract of the linked commitment; the draft's uuid is the upload subject."
    type SpecialTermsSignedPaper {
        subjectUuid: String!
        contractId: ID!
        contractNumber: String!
        required: [String!]!
        attached: [SpecialTermsSignedPaperFile!]!
        missing: [String!]!
    }

    extend type Query {
        "Null when the terms link no commitment or are not visible to the caller."
        specialTermsSignedPaper(entryId: ID!): SpecialTermsSignedPaper
    }
`;
