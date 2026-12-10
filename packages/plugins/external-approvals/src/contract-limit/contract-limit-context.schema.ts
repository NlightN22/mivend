import { gql } from 'graphql-tag';

export const contractLimitContextSchema = gql`
    "One month of net sales (posted sales minus returns, no VAT) in the contract currency."
    type ContractLimitTurnoverMonth {
        "First day of the month, YYYY-MM-DD."
        month: String!
        amount: Float!
        orderCount: Int
    }

    "The client picture the approvers will see with a limit change; a figure with no source is null."
    type ContractLimitChangeContext {
        currency: String!
        currentDebt: Float
        overdueAmount: Float
        overdueCount: Int
        oldestOverdueDays: Int
        turnover12m: Float
        averageCheck: Float
        turnoverLast30Days: Float
        turnoverPrev30Days: Float
        "Unpaid open deferred orders not yet in the ERP balance."
        openDeferredOrders: Float
        "Total limit of the counterparty contracts; null when there is none."
        currentLimit: Float
        "Debt plus open deferred orders as a percent of the total limit; null without a limit."
        limitUsedPercent: Int
        "The last 12 months, oldest first, zero months filled; null when the analytics service cannot answer."
        turnoverSeries: [ContractLimitTurnoverMonth!]
    }

    extend type Query {
        contractLimitChangeContext(contractId: ID!): ContractLimitChangeContext!
    }
`;
