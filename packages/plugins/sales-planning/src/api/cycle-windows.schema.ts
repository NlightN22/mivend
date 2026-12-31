// SDL fragment composed in admin.schema.ts.
export const cycleWindowsSdl = `
    enum CycleWindowMethod {
        expected
        even
        history
    }

    input CycleWindowInput {
        "Set to change an existing window; its territory, partner and KPI do not change."
        id: ID
        territoryId: ID!
        partnerId: String!
        metric: String!
        "First day of the first month (YYYY-MM-01)."
        startMonth: String!
        "First day of the last month, at most 12 months in all."
        endMonth: String!
        target: Money!
        method: CycleWindowMethod!
        "First day of the month the order is expected; the expected method only."
        expectedMonth: String
    }

    type CycleWindowMonth {
        month: String!
        amount: Money!
    }

    type CycleWindow {
        id: ID!
        territoryId: ID!
        partnerId: String!
        metric: String!
        startMonth: String!
        endMonth: String!
        target: Money!
        method: CycleWindowMethod!
        expectedMonth: String
        months: [CycleWindowMonth!]!
    }

    type CycleWindowProgressMonth {
        month: String!
        plan: Money!
        "Null when the figure cannot be read; never zero for a gap."
        fact: Money
        cumulativePlan: Money!
        cumulativeFact: Money
    }

    type CycleWindowProgress {
        window: CycleWindow!
        target: Money!
        months: [CycleWindowProgressMonth!]!
    }

    type PartnerCycleProfile {
        partnerId: String!
        orderCycleMonths: Int
        tenderDriven: Boolean!
    }

    input PartnerCycleProfileInput {
        partnerId: String!
        orderCycleMonths: Int
        tenderDriven: Boolean!
    }

    extend type Query {
        cycleWindows(territoryId: ID, partnerId: String): [CycleWindow!]!
        cycleWindowProgress(id: ID!): CycleWindowProgress
        partnerCycleProfile(partnerId: String!): PartnerCycleProfile!
    }

    extend type Mutation {
        saveCycleWindow(input: CycleWindowInput!): CycleWindow!
        removeCycleWindow(id: ID!): Boolean!
        setPartnerCycleProfile(input: PartnerCycleProfileInput!): PartnerCycleProfile!
    }
`;
