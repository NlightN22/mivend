import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const rebateSignedDocumentsSchema: DocumentNode = gql`
    "A contract the agreement is signed against; isDefault is true for the preview of an unsaved list, saved when the agreement is filed."
    type RebateCoveredContract {
        contractId: ID!
        number: String!
        name: String
        counterpartyId: ID!
        isDefault: Boolean!
    }

    type RebateSignedDocumentFile {
        uuid: String!
        kind: String!
        fileName: String!
        downloadUrl: String!
    }

    "Required, attached and missing signed document kinds of one covered contract."
    type RebateSignedDocumentContract {
        contractId: ID!
        contractNumber: String!
        contractName: String
        required: [String!]!
        attached: [RebateSignedDocumentFile!]!
        missing: [String!]!
    }

    "blocking: the control policy refuses filing and activation while a document is missing (consequence block)."
    type RebateSignedDocuments {
        agreementUuid: String!
        defaulted: Boolean!
        complete: Boolean!
        blocking: Boolean!
        contracts: [RebateSignedDocumentContract!]!
    }

    extend type RebateAgreement {
        coveredContracts: [RebateCoveredContract!]!
    }

    extend type Query {
        "Null when the agreement does not exist."
        rebateAgreementSignedDocuments(uuid: String!): RebateSignedDocuments
    }

    extend type Mutation {
        "Replaces the covered contracts of a draft; each must be a customer contract of a counterparty linked to the partner."
        setRebateAgreementCoveredContracts(uuid: String!, contractIds: [ID!]!): RebateAgreement!
    }
`;
