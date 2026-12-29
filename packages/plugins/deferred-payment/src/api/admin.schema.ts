import { gql } from 'graphql-tag';

export const adminApiExtensions = gql`
    extend type Order {
        creditLimitExceeded: Boolean!
        "The order is held for overdue debt."
        creditOverdue: Boolean!
        "What can ship now from warehouse stock; the credit limit is judged on it."
        shippableAmount: Money!
    }

    type CreditSummary {
        level: String!
        hasCredit: Boolean!
        limit: Float!
        used: Float!
        available: Float!
    }

    extend type Query {
        "The figures the order check uses for a partner (needs ReadPartners and ReadCounterpartyCredit)."
        partnerCreditSummary(partnerId: ID!): CreditSummary
        creditLimitExceededCounterpartyIds: [ID!]!
    }
`;
