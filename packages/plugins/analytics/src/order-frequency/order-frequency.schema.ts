import gql from 'graphql-tag';

export const orderFrequencySchema = gql`
    input OrderFrequencyInput {
        from: DateTime!
        to: DateTime!
        timeZone: String
        "Customers listed, at most 100; default 20."
        limit: Int
    }

    type OrderFrequencyCurrency {
        currency: String!
        orderCount: Int!
        ordersWithoutAmount: Int!
        amount: String!
        "Null when no order of the currency has an amount."
        averageCheck: String
    }

    type OrderFrequencyCustomer {
        "Null when the counterparty is not named to the caller."
        counterpartyId: ID
        name: String
        "Orders of every currency (all non-cancelled orders, not sales documents)."
        orderCount: Int!
        "Median days between ordering days; null when there is no interval (one ordering day), never zero."
        medianIntervalDays: String
        intervalCount: Int!
        "Each currency is its own figure; never summed."
        currencies: [OrderFrequencyCurrency!]!
    }

    type OrderFrequency {
        state: OrderAnalyticsState!
        rowLimit: Int!
        "There are more customers than listed; the list is the top by orders."
        cut: Boolean!
        customers: [OrderFrequencyCustomer!]!
        unresolvedCurrencies: [String!]!
    }

    extend type Query {
        "Order frequency and average order of the caller's visible customers, the most ordering first."
        ownOrderFrequency(input: OrderFrequencyInput!): OrderFrequency!
    }
`;
