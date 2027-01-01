import gql from 'graphql-tag';

export const salesDynamicsCardSchema = gql`
    input SalesDynamicsCardInput {
        "Whole calendar months as UTC month starts: from is the first day of the first month, to the first day after the last."
        from: DateTime!
        to: DateTime!
        "Whole brand names to split the chart by (at most 50); empty is one total series."
        brandNames: [String!]
        timeZone: String
    }

    type SalesDynamicsChange {
        amount: String!
        delta: String!
        "Empty base is null, never 0 %."
        percent: String
    }

    type SalesDynamicsTile {
        amount: String!
        previous: SalesDynamicsChange!
        yearAgo: SalesDynamicsChange!
        "Set when the tile and its comparisons cover only the complete days 1..N of an incomplete month (0 on its first day, no comparison yet); null for a whole month."
        windowDays: Int
        "Set when the previous month is shorter than windowDays: the days of it that were compared."
        previousDays: Int
        "Set when the same month a year ago is shorter than windowDays: the days of it that were compared."
        yearAgoDays: Int
    }

    type SalesDynamicsSeries {
        key: String!
        label: String!
        "One amount per month of the window, 0.00 for a month without sales."
        values: [String!]!
    }

    type SalesDynamicsCurrency {
        currency: String!
        series: [SalesDynamicsSeries!]!
        tile: SalesDynamicsTile
    }

    type SalesDynamicsCard {
        state: OrderAnalyticsState!
        "First day of each month of the window."
        months: [String!]!
        "True with a brand split: line revenue without VAT, not the document total."
        lineBasis: Boolean!
        currencies: [SalesDynamicsCurrency!]!
        unresolvedCurrencies: [String!]!
        "Some counterparties of the subject are outside the caller's visibility, so the figures are partial."
        partiallyVisible: Boolean!
    }

    extend type Query {
        counterpartySalesDynamics(
            counterpartyId: ID!
            input: SalesDynamicsCardInput!
        ): SalesDynamicsCard!
        "Sales of every customer the caller may see, no brand split."
        ownSalesDynamics(input: SalesDynamicsCardInput!): SalesDynamicsCard!
        contractSalesDynamics(contractId: ID!, input: SalesDynamicsCardInput!): SalesDynamicsCard!
    }
`;
