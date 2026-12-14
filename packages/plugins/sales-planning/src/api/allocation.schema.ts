// SDL fragment composed in admin.schema.ts.
export const allocationSdl = `
    "How a line is distributed to its children: typed or weighted by hand, evenly, by the fact of a past period, or by the same months a year earlier."
    enum SalesPlanAllocationMethod {
        manual
        even
        weights
        history
        seasonality
    }

    input SalesPlanAllocationInput {
        versionId: ID!
        parentLineId: ID!
        method: SalesPlanAllocationMethod!
        "Kept back from the children; refused unless the planning model allows a reserve."
        reserveAmount: Money!
        "weights: relative figures; manual: the amounts typed. A child left out counts zero."
        figures: [SalesPlanAllocationFigureInput!]
        "history and seasonality: the basis of the fact, the plan basis when omitted."
        historyBasis: SalesPlanBasis
        "history only: the past period read, both days included."
        historyFrom: String
        historyTo: String
    }

    input SalesPlanAllocationFigureInput {
        lineId: ID!
        value: Money!
    }

    type SalesPlanAllocationRow {
        lineId: ID!
        subjectId: String!
        subjectName: String
        currentAmount: Money!
        "The figure the share comes from (weight, fact); null for even and manual."
        figure: Money
        proposedAmount: Money!
    }

    type SalesPlanAllocationPreview {
        parentLineId: ID!
        metric: String!
        method: SalesPlanAllocationMethod!
        amount: Money!
        reserveAmount: Money!
        reserveAllowed: Boolean!
        "amount - children - reserve; zero for every computed method, free for manual."
        remainder: Money!
        historyBasis: SalesPlanBasis
        historyFrom: String
        historyTo: String
        rows: [SalesPlanAllocationRow!]!
    }

    extend type Query {
        "Dry run of an allocation: nothing is saved. Refused with HISTORY_UNAVAILABLE (reason) when the fact cannot be read, NO_BASIS when every figure is zero."
        previewSalesPlanAllocation(input: SalesPlanAllocationInput!): SalesPlanAllocationPreview!
    }

    extend type Mutation {
        "Writes the children of one line as the preview computes them and stores the method and the reserve; ALLOCATION_STALE when the line or its children changed since."
        allocateSalesPlanLine(input: SalesPlanAllocationInput!): SalesPlanVersion!
    }
`;
