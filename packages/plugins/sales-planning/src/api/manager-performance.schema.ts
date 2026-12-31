// SDL fragment composed in admin.schema.ts.
export const managerPerformanceSdl = `
    "One line of a manager in an approved plan of a month: plan against fact, with the brands the KPI is counted over."
    type SalesPlanManagerPerformance {
        lineId: ID!
        planNumber: String!
        metric: String!
        name: String!
        "money or the physical unit of the KPI (for example weight_kg)."
        unit: String!
        "Brand sets of the KPI; empty for a plain plan."
        brands: [String!]!
        periodStart: String!
        periodEnd: String!
        "Minor units, or grams for a weight KPI."
        plan: Money!
        "Null, never zero, when analytics does not answer or the caller may not read it."
        fact: Money
        unavailableReason: String
    }

    extend type Query {
        "The manager's own lines of the approved plans overlapping the month (YYYY-MM), only those in the caller's plan scope."
        salesPlanManagerPerformance(administratorId: ID!, month: String!): [SalesPlanManagerPerformance!]!
    }
`;
