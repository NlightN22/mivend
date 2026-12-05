// SDL fragment composed in admin.schema.ts.
export const rangeChangesSdl = `
    "A product range change that took pairs of customers away from the primary territory of a plan; it stops being listed once a revision acknowledges it or it is dismissed as not affecting the plan."
    type SalesPlanRangeChange {
        "The change uuid; the key of the acknowledgement."
        id: ID!
        productTerritoryId: ID!
        productTerritoryName: String!
        "ISO date the products moved from."
        effectiveFrom: String!
        recordedAt: DateTime!
        "Customers of the plan's territory that now have products with the product territory."
        customers: Int!
        products: Int!
        "Whether the caller may answer that the change does not affect the plan."
        canDismiss: Boolean!
    }

    "A suggested amount for one customer line; the manager applies it or edits it, nothing is saved by the server."
    type SalesPlanRangeSuggestion {
        lineId: ID!
        subjectId: String!
        "The customer's name when known; the id is shown otherwise."
        subjectName: String
        metric: String!
        previousAmount: Money!
        suggestedAmount: Money!
    }
`;
