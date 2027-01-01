import gql from 'graphql-tag';

export const contractFileAdminSchema = gql`
    "A scan or other file attached to an ERP contract; never sent to the ERP (#405)."
    type ContractFile {
        id: ID!
        uuid: String!
        contractId: ID!
        "Set on a file of an amendment (kind amendment); the contract's own file list leaves such files out"
        amendmentId: ID
        "scan | power-of-attorney-scan | other | amendment | supplementary-agreement"
        kind: String!
        "The object a signed document belongs to (for example rebate-agreement) and its uuid; null for other kinds"
        subjectType: String
        subjectUuid: String
        fileName: String!
        sizeBytes: Int!
        uploadedBy: String
        createdAt: DateTime!
        downloadUrl: String!
        "SHA-256 of the received bytes, computed by the server; null for a file stored before it existed"
        sha256: String
        "own-form | client-form, set when a staff member confirms the signature"
        origin: String
        "The signing day the staff member confirmed (YYYY-MM-DD)"
        signedOn: String
        confirmedAt: DateTime
        confirmedBy: String
        "Advisory read of the scan's QR code: pending | found | partial | mismatch | no-code | unreadable; null for other kinds. The signature itself is never checked."
        verificationStatus: String
        verifiedAt: DateTime
        "pages, pagesWithoutCode, documentNumber and the rules that failed"
        verificationFacts: JSON
        "A staff member confirmed this scan although its code named another document"
        mismatchAcknowledged: Boolean!
    }

    "A customer contract of a counterparty with its files; hasScan is the control flag for an active contract."
    type CounterpartyContract {
        id: ID!
        erpId: String
        name: String
        isActive: Boolean!
        currency: String
        hasScan: Boolean!
        "A confirmed scan exists; origin and QR never count"
        hasVerifiedSignedCopy: Boolean!
        files: [ContractFile!]!
    }

    type CounterpartyContractPage {
        items: [CounterpartyContract!]!
        totalItems: Int!
    }

    extend type Query {
        "search matches the contract name or ERP id; withoutScan keeps active contracts lacking a scan."
        counterpartyContracts(
            counterpartyId: ID!
            search: String
            withoutScan: Boolean
            skip: Int
            take: Int
        ): CounterpartyContractPage!
    }

    extend type Mutation {
        "A new scan replaces the contract's previous scan. A signed-document kind names the object it was signed for (subjectType and subjectUuid) and replaces the previous file of the same object."
        uploadContractFile(
            contractId: ID!
            kind: String!
            file: Upload!
            amendmentId: ID
            subjectType: String
            subjectUuid: String
        ): ContractFile!
        deleteContractFile(uuid: String!): Boolean!
        "First confirmation of the signature of a stored scan or amendment file (origin own-form | client-form, signing day YYYY-MM-DD, not in the future)."
        confirmContractFile(
            uuid: String!
            origin: String!
            signedOn: String!
            acknowledgeMismatch: Boolean
        ): ContractFile!
        "Changes origin and signing day of an already confirmed file; the journal keeps both values."
        correctContractFileConfirmation(
            uuid: String!
            origin: String!
            signedOn: String!
            acknowledgeMismatch: Boolean
        ): ContractFile!
    }
`;

export const contractFileShopSchema = gql`
    type ShopContractFile {
        uuid: String!
        contractId: ID!
        contractName: String
        kind: String!
        fileName: String!
        createdAt: DateTime!
        downloadUrl: String!
    }

    type ShopContractFilePage {
        items: [ShopContractFile!]!
        totalItems: Int!
    }

    extend type Query {
        myContractFiles(skip: Int, take: Int): ShopContractFilePage!
    }
`;
