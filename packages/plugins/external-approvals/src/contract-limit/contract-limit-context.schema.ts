import { gql } from 'graphql-tag';

export const contractLimitContextSchema = gql`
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
    }

    extend type Query {
        contractLimitChangeContext(contractId: ID!): ContractLimitChangeContext!
    }
`;
