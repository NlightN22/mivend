// SDL fragment composed in admin.schema.ts.
export const companyAssignmentSdl = `
    "A part of the company target given to the head of one territory, per KPI."
    type SalesPlanCompanyAssignment {
        versionId: ID!
        territoryId: ID!
        territoryName: String!
        metric: String!
        "Minor units of money, or grams for a weight KPI."
        amount: Money!
    }

    input SalesPlanCompanyAssignmentInput {
        territoryId: ID!
        metric: String!
        amount: Money!
    }

    extend type Query {
        "The company-wide scope reads every row (of a draft too with versionId); a head reads only the rows of the own territories of the approved company plan."
        salesPlanCompanyAssignments(month: String!, versionId: ID): [SalesPlanCompanyAssignment!]!
    }

    extend type Mutation {
        "Replaces the assignments of a company plan draft. Needs EditSalesPlans and the company-wide plan scope; never blocks on the sum."
        setSalesPlanCompanyAssignments(versionId: ID!, items: [SalesPlanCompanyAssignmentInput!]!): [SalesPlanCompanyAssignment!]!
    }
`;
