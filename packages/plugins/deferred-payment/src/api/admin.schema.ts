import { gql } from 'graphql-tag';

export const adminApiExtensions = gql`
    extend type Order {
        creditLimitExceeded: Boolean!
        "The order is held for overdue debt."
        creditOverdue: Boolean!
        "What can ship now from warehouse stock; the credit limit is judged on it."
        shippableAmount: Money!
    }

    extend type Query {
        creditLimitExceededCounterpartyIds: [ID!]!
    }
`;
