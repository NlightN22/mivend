import gql from 'graphql-tag';

export const flatDiscountReportSchema = gql`
    "Filtered inside the caller's scope; customer matches the visible recipients by name, partner by partner id."
    input FlatDiscountReportFilterParameter {
        customer: GroupStringOperators
        partner: StringOperators
        _and: [FlatDiscountReportFilterParameter!]
    }

    input FlatDiscountReportOptions {
        skip: Int
        take: Int
        "Partner name or number, a visible recipient's legal or short name, or a document number."
        search: String
        filter: FlatDiscountReportFilterParameter
    }

    "One flat ERP discount of one counterparty: positive percent, no condition and no end date. ERP-owned."
    type FlatDiscountLine {
        setupId: ID!
        documentNumber: String!
        "erp-setup"
        source: String!
        counterpartyId: ID!
        counterpartyName: String!
        percent: Float!
        validFrom: DateTime!
        allProducts: Boolean!
        lastOrderAt: DateTime
    }

    "A partner (the commercial unit) with its flat discounts; partnerId is null for counterparties without a partner."
    type FlatDiscountPartnerRow {
        partnerId: ID
        partnerNumber: String
        partnerName: String
        counterpartyCount: Int!
        discountCount: Int!
        maxPercent: Float!
        "The latest order of the counterparties shown under the partner."
        lastOrderAt: DateTime
        "The first lines only (bounded); discountCount is the real total."
        lines: [FlatDiscountLine!]!
    }

    type FlatDiscountReport {
        items: [FlatDiscountPartnerRow!]!
        totalItems: Int!
    }

    extend type Query {
        flatDiscountReport(options: FlatDiscountReportOptions): FlatDiscountReport!
    }
`;
