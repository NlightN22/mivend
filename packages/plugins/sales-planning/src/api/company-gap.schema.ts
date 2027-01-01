// SDL fragment composed in admin.schema.ts.
export const companyGapSdl = `
    "One department plan next to the company plan; only counted is added to the departments' sum."
    type SalesPlanCompanyGapDepartment {
        departmentErpId: String!
        departmentName: String!
        planId: ID!
        number: String!
        "Null unless counted: only approved amounts of a plan of the whole month on the company plan basis are shown."
        amount: Money
        "counted, notApproved, otherPeriod or otherBasis."
        state: String!
    }

    type SalesPlanCompanyGapKpi {
        metric: String!
        metricName: String!
        "money (minor units), weight_kg (grams) or count (whole partners)."
        unit: String!
        companyAmount: Money!
        departmentsAmount: Money!
        "Company minus departments: positive is not distributed yet, negative is a surplus."
        gap: Money!
        "Given to the heads of territories by the company plan, and the part not given yet (information only)."
        assignedToHeads: Money!
        notAssigned: Money!
        departments: [SalesPlanCompanyGapDepartment!]!
    }

    type SalesPlanCompanyGap {
        month: String!
        "Null when no approved company plan covers the month."
        companyPlanNumber: String
        kpis: [SalesPlanCompanyGapKpi!]!
    }

    extend type Query {
        "Information only. Needs ReadSalesPlans and the company-wide plan scope; anyone else is refused."
        salesPlanCompanyGap(month: String!): SalesPlanCompanyGap!
    }
`;
