export const creditWarningShopSchema = `
    extend type Query {
        "Share of the credit limit, in percent, from which it counts as nearly used"
        creditWarningPercent: Int!
    }
`;

export const creditWarningAdminSchema = `
    ${creditWarningShopSchema}
    extend type Mutation {
        setCreditWarningPercent(percent: Int!): Int!
    }
`;
