// SDL fragment composed in admin.schema.ts.
export const changesSdl = `
    enum SalesPlanChangeKind {
        range
        transferIn
        transferOut
    }

    "An approved territory transfer reaching into the plan period that no revision verifies yet and the plan has not dismissed."
    type SalesPlanTransferChange {
        "The transfer uuid; pass it to dismissSalesPlanRangeChange."
        id: ID!
        "transferIn or transferOut."
        kind: SalesPlanChangeKind!
        "The other side of the move."
        territoryName: String!
        effectiveFrom: String!
        customers: Int!
        "Zero for a move of customers."
        products: Int!
        canDismiss: Boolean!
    }

    "A range change or transfer answered as not affecting the plan, as it read at that moment."
    type SalesPlanDismissedChange {
        id: ID!
        kind: SalesPlanChangeKind!
        territoryName: String!
        effectiveFrom: String!
        customers: Int!
        products: Int!
        comment: String!
        dismissedByName: String
        dismissedAt: DateTime!
    }

    extend type Query {
        salesPlanTransferChanges(planId: ID!): [SalesPlanTransferChange!]!
        "Newest first."
        salesPlanDismissedChanges(planId: ID!): [SalesPlanDismissedChange!]!
    }
`;
