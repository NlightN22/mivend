import type { DocumentNode } from 'graphql';
import gql from 'graphql-tag';

export const contractDocumentSchema: DocumentNode = gql`
    "A printed contract form; the stored PDF is what downloadUrl serves, whatever the template says now."
    type ContractDocument {
        uuid: String!
        contractId: ID!
        templateKind: String!
        "Numeric document number."
        number: String!
        "The contract change a supplementary agreement was printed for."
        amendmentId: ID
        "The confirmed contract file a registration sheet was issued for."
        sourceFileUuid: String
        "'default' when the product's own body printed, 'uploaded' for an approved upload; null before this was recorded."
        bodySource: String
        issuedAt: DateTime!
        issuedByName: String!
        downloadUrl: String!
    }

    extend type Query {
        "Newest first, at most 200; empty for a contract the caller does not see."
        contractDocuments(contractId: ID!): [ContractDocument!]!
    }

    extend type Mutation {
        "Prints a contract form (contract-framework, contract-deferred-payment, contract-commitment-annex, contract-supplementary-agreement) from the approved template and keeps the PDF; the equipment annex has its own action; refusals carry TEMPLATE_* or CONTRACT_FORM_* codes or a plain reason."
        printContractDocument(
            contractId: ID!
            kind: String!
            amendmentId: ID
            language: String
        ): ContractDocument!

        "Issues the registration sheet of a confirmed contract file (one per file, a second call returns the first); refused until the signature is confirmed or while no approved body of the kind exists."
        issueContractFileSheet(fileUuid: String!, language: String): ContractDocument!
    }
`;
