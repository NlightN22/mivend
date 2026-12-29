import { gql } from 'graphql-tag';

export const shopApiExtensions = gql`
    type DeferredCreditPreview {
        exceeded: Boolean!
        "The buyer's debt is overdue: the order waits for a manager like an over-limit one."
        overdue: Boolean!
        availableCredit: Float!
        orderAmount: Float!
        "What can ship now from warehouse stock; the credit limit is judged on it."
        shippableAmount: Float!
        "Limit control applies: the counterparty has a credit limit and payment delay days."
        limitControlled: Boolean!
        "The branch lets an over-limit order go on after the customer acknowledges it."
        allowExceedingCreditLimit: Boolean!
        "Checkout must show the over-limit warning and an acknowledgement."
        acknowledgementRequired: Boolean!
        "What an online card payment is created for: existing excess over the limit plus the order total."
        payableCardAmount: Float!
        "Payment forms the customer can choose: cash, bank-transfer, card."
        availableForms: [String!]!
    }

    type CreditSummary {
        "Which limit decides at an order: the partner's or the counterparty's own."
        level: String!
        "A limit above zero and a payment term: deferral is available."
        hasCredit: Boolean!
        limit: Float!
        "Balance plus open orders not yet in the balance (summed over the partner's counterparties at partner level)."
        used: Float!
        available: Float!
    }

    extend type Order {
        "What can ship now from warehouse stock; the credit limit is judged on it."
        shippableAmount: Money!
    }

    extend type Query {
        deferredCreditPreview: DeferredCreditPreview!
        "The figures the order check uses for the signed-in buyer's counterparty."
        myCreditSummary: CreditSummary
    }
`;
