// SDL fragment composed in admin.schema.ts.
export const planFactDailySdl = `
    "A plan line selectable in the plan against fact of the month chart."
    type SalesPlanFactDailyLine {
        lineId: ID!
        planNumber: String!
        name: String!
        "Brand sets of the KPI; empty for a plain plan."
        brands: [String!]!
    }

    type SalesPlanFactDailyPoint {
        "Calendar day, YYYY-MM-DD."
        day: String!
        "Cumulative fact from the first of the month to the end of this day, minor units."
        cumulative: Money!
    }

    "The cumulative fact of one turnover plan line of the caller by day of the month, against its plan."
    type SalesPlanFactDaily {
        "OK, NO_PLAN, FORBIDDEN, UNSUPPORTED, HIDDEN (customers outside the caller's scope) or UNAVAILABLE."
        state: String!
        month: String!
        "The last day of the series (the business-zone today, cut to the month)."
        asOf: String!
        lines: [SalesPlanFactDailyLine!]!
        lineId: ID
        "Minor units."
        plan: Money
        "Minor units: the last cumulative value, equal to the month fact of the line."
        fact: Money
        days: [SalesPlanFactDailyPoint!]!
    }

    extend type Query {
        "The caller's own turnover plan lines of the month (YYYY-MM) and the cumulative fact by day of the chosen one (the first when lineId is omitted)."
        salesPlanFactDaily(administratorId: ID!, month: String!, lineId: ID): SalesPlanFactDaily!
    }
`;
