// SDL fragment composed in admin.schema.ts: the split of a count KPI's fact by one dimension.
export const countSplitSdl = `
    enum SalesPlanCountSplitBy {
        brand
        productCategory
        manager
    }

    type SalesPlanCountSplitRow {
        "ERP id of the brand, category or manager; null for customers without one."
        valueId: String
        "Empty when valueId is null."
        name: String!
        activeUnits: Int!
    }

    type SalesPlanCountSplit {
        "Why there are no rows (never partial rows); null when the rows are the answer."
        unavailableReason: String
        rows: [SalesPlanCountSplitRow!]!
    }

    extend type Query {
        "Active customers of a count KPI in one month per value of a dimension. A customer can sit in several values, so the rows are never added up; there are no plans per value."
        salesPlanCountSplit(
            planId: ID!
            lineId: ID!
            kpiCode: String!
            month: String!
            by: SalesPlanCountSplitBy!
        ): SalesPlanCountSplit!
    }
`;
