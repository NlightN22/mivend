// SDL fragment composed in admin.schema.ts.
export const companyCountSdl = `
    "The company figure of a count KPI in one sales channel: counts are never added up across channels."
    type SalesPlanCompanyCountChannel {
        metric: String!
        metricName: String!
        channelId: ID!
        channelName: String!
        "Active primary territories of the channel."
        territories: Int!
        "The counts given to the heads of the channel's territories."
        target: Int!
        "Sum of the count facts of the channel's approved territory plans; null with a reason when one territory has none."
        fact: Int
        unavailableReason: String
    }

    extend type Query {
        "Company-wide scope only. One row per channel and count KPI of a company plan version; a channel without territory has no row."
        salesPlanCompanyCountChannels(versionId: ID!): [SalesPlanCompanyCountChannel!]!
    }
`;
