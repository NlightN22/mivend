import gql from 'graphql-tag';

export const marketingActivityResultsSchema = gql`
    "Shipped sales without VAT, net of returns, in one currency."
    type MarketingActivityResultsLine {
        currency: String!
        sales: String!
        previousSales: String!
        "Estimate of what the percent took off these sales if all of them got it; null when it cannot be told."
        discountCost: String
    }

    type MarketingActivityResults {
        "ok | not-approved | not-started | unavailable; only ok carries figures, a missing figure is never zero."
        state: String!
        "Completed days of the activity; null before there are any."
        periodFrom: DateTime
        periodTo: DateTime
        "The same number of days right before the activity."
        previousFrom: DateTime
        previousTo: DateTime
        "The figures count all products, not only the chosen group."
        allProducts: Boolean!
        "An activity for all customers: sales are counted for every customer, not only the price type's."
        allCustomers: Boolean!
        lines: [MarketingActivityResultsLine!]!
        "Planned sales of the activity as a decimal string in targetCurrency; null when no target was set."
        targetSales: String
        targetCurrency: String!
    }

    extend type Query {
        marketingActivityResults(id: ID!): MarketingActivityResults!
    }
`;
