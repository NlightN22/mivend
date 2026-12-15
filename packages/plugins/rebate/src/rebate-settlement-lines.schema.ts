export const rebateSettlementLinesSchema = `
    type RebateSettlementLine {
        documentId: String!
        "May be empty while the ERP has no header of the document."
        documentNumber: String
        "'sale', or 'return' in a recovery."
        documentType: String!
        documentDate: String!
        "For a return, the realization it names."
        baseDocumentId: String
        productErpId: String!
        productName: String
        productSku: String
        "Decimal with up to three digits, null when the source has none."
        quantity: String
        baseAmount: Float!
        rebateAmount: Float!
    }

    type RebateSettlementLineList {
        items: [RebateSettlementLine!]!
        totalItems: Int!
    }

    extend type Query {
        "One page of the lines of a settlement in the order they were stored; take is at most 200."
        rebateSettlementLines(uuid: String!, take: Int, skip: Int): RebateSettlementLineList!
    }
`;
