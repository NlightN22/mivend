import gql from 'graphql-tag';

export const salesConcentrationSchema = gql`
    input SalesConcentrationInput {
        from: DateTime!
        to: DateTime!
        timeZone: String
    }

    type SalesConcentrationRow {
        "1 is the largest."
        rank: Int!
        "Null when the counterparty is not named to the caller."
        counterpartyId: ID
        name: String
        amount: String!
        "Percent of the ranked total of the currency."
        share: String!
        cumulativeShare: String!
        "A, B or C."
        abcClass: String!
    }

    type SalesConcentrationClassTotal {
        abcClass: String!
        count: Int!
        amount: String!
        share: String!
    }

    type SalesConcentrationCurrency {
        currency: String!
        rows: [SalesConcentrationRow!]!
        "A class without members is absent."
        classes: [SalesConcentrationClassTotal!]!
        totalAmount: String!
        rankedCount: Int!
        "Counterparties with zero or negative net sales: not ranked."
        notPositiveCount: Int!
        "The ranking has more rows than listed."
        cut: Boolean!
    }

    type SalesConcentration {
        state: OrderAnalyticsState!
        "Class thresholds used, in percent of net sales."
        classAPercent: Int!
        classBPercent: Int!
        "Rows requested per currency."
        rowLimit: Int!
        currencies: [SalesConcentrationCurrency!]!
        unresolvedCurrencies: [String!]!
    }

    extend type Query {
        "Counterparties of the caller's visibility scope ranked by net sales, one ranking per currency."
        ownSalesConcentration(input: SalesConcentrationInput!): SalesConcentration!
    }
`;
