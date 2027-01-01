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
        "Equipment annex: the annex whose unrepaid part this annex carries."
        previousAnnexUuid: String
        "Equipment annex: the outcome of the act that settled it (write_off, carry_over, return)."
        settlement: String
        settledAt: DateTime
        "Equipment annex: the settlement act that settled it."
        settledByActUuid: String
        "Equipment annex: end of the repayment term, yyyy-mm-dd."
        annexTermTo: String
        "Settlement act: the annex it settles and the chosen outcome."
        actAnnexUuid: String
        actOutcome: String
        "Settlement act: pending (waiting for approval), approved, voided (rejected) or cancelled (withdrawn or cancelled in the approvals service)."
        actState: String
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
        "Prints a contract form (contract-framework, contract-deferred-payment, contract-commitment-annex, contract-supplementary-agreement) from the approved template and keeps the PDF; the equipment annex and its settlement act have their own actions; refusals carry TEMPLATE_* or CONTRACT_FORM_* codes or a plain reason."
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
