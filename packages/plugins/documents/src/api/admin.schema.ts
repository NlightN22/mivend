import { gql } from 'graphql-tag';

export const adminApiExtensions = gql`
    type Document {
        id: ID!
        type: String!
        number: String!
        issueDate: DateTime!
        amount: Int
        currencyCode: String
        status: String!
        counterpartyId: ID!
        orderId: ID
        fileUrl: String
        "Authorized download path of a generated PDF; null until ready."
        pdfUrl: String
    }

    type DocumentList {
        items: [Document!]!
        totalItems: Int!
    }

    input DocumentListOptions {
        take: Int
        skip: Int
        type: String
        "Exact-match multi-select, populated from documentTypes — see that query's doc comment."
        types: [String!]
        statuses: [String!]
        excludeStatuses: [String!]
        "The empty string stands for no customer or no group."
        counterpartyIds: [String!]
        excludeCounterpartyIds: [String!]
        customerGroups: [String!]
        excludeCustomerGroups: [String!]
        "Substring match against the document's own number (ILIKE)."
        search: String
    }

    type OrganizationRequisites {
        id: ID!
        erpId: String!
        legalName: String!
        isActive: Boolean!
        createdAt: DateTime!
        "Electronic document exchange id, printed in the requisites"
        edoId: String
        "Basis the head signs contracts on, typed by staff; a contract cannot be printed while it is empty"
        signerBasis: String
        "E-mail printed in the requisites of contracts"
        email: String
        "True when both inn and legalAddress are non-null (see OrganizationFieldResolver)."
        hasCompleteRequisites: Boolean!
    }

    "Seller requisites of the organization that issued a proforma invoice."
    type ProformaInvoiceSeller {
        legalName: String!
        inn: String
        kpp: String
        legalAddress: String
        bankName: String
        bankAccount: String
        bankBik: String
        correspondentAccount: String
    }

    "A way to print a proforma invoice, identified by its code (invoice, offer)."
    type PrintForm {
        code: String!
        "Authorized download path of this form's PDF; null until the document is ready."
        pdfUrl: String
    }

    extend type ProformaInvoice {
        seller: ProformaInvoiceSeller
        "The printable document of this snapshot; null until the document row exists."
        document: Document
        "Print forms available for this proforma invoice (a cancelled one has no offer)."
        printForms: [PrintForm!]!
    }

    "Shortens a legal-form phrase in the payment QR recipient name only; the printed name stays full."
    type LegalNameAbbreviation implements Node {
        id: ID!
        createdAt: DateTime!
        updatedAt: DateTime!
        uuid: String!
        phrase: String!
        abbreviation: String!
    }

    type LegalNameAbbreviationList implements PaginatedList {
        items: [LegalNameAbbreviation!]!
        totalItems: Int!
    }

    input LegalNameAbbreviationInput {
        phrase: String!
        abbreviation: String!
    }

    extend type Query {
        legalNameAbbreviations: LegalNameAbbreviationList!
        # Visibility inherits counterparty visibility — no dedicated permission, filtered by
        # the same counterpartyId (see docs/ai/manager-portal-concept.md §3.3 "/documents").
        # counterpartyId/orderId narrow server-side (still intersected with the caller's
        # visible-counterparty scope) — a caller must never fetch an unbounded page and filter
        # client-side (see the backend-plugin-rules skill's pagination rule).
        documents(options: DocumentListOptions, counterpartyId: ID, orderId: ID): DocumentList!
        # Real distinct Document.type values within the caller's visible-counterparty scope
        # (optionally narrowed further to one counterparty) — backs the manager portal's Type
        # column checklist filter with live data instead of a hardcoded dropdown (the backend-plugin-rules skill's
        # "Business data must live in the database": document type is free-text ERP data with no
        # fixed value set).
        documentTypes(counterpartyId: ID): [String!]!
        # id/erpId lookup for our own legal entities — see docs/payments.md "Organizations".
        organizationRequisites: [OrganizationRequisites!]!
    }

    extend type Mutation {
        createLegalNameAbbreviation(input: LegalNameAbbreviationInput!): LegalNameAbbreviation!
        updateLegalNameAbbreviation(
            id: ID!
            input: LegalNameAbbreviationInput!
        ): LegalNameAbbreviation!
        deleteLegalNameAbbreviation(id: ID!): Boolean!
        generateContract(counterpartyId: ID!): Boolean!
        # Logo is set here, never pushed by the ERP — see
        # OrganizationRequisites.logoAssetId for why. Upload the logo as a
        # regular Vendure Asset first (createAssets), then pass its id.
        setOrganizationLogo(erpId: String!, assetId: ID!): Boolean!
        setOrganizationEdoId(erpId: String!, edoId: String): OrganizationRequisites!
        setOrganizationContractFacts(
            erpId: String!
            signerBasis: String
            email: String
        ): OrganizationRequisites!
    }
`;
