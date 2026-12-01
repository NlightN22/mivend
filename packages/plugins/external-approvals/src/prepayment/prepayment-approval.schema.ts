import { gql } from 'graphql-tag';

export const prepaymentApprovalSchema = gql`
    type OrderPrepaymentApproval {
        "True when staff can still request a credit limit for this unpaid prepayment order."
        canRequest: Boolean!
        "waiting, approved or rejected; null while no prepayment request exists."
        state: String
    }

    extend type Query {
        orderPrepaymentApproval(orderId: ID!): OrderPrepaymentApproval!
    }

    extend type Mutation {
        "Staff action (#437): asks the approvals service for a credit limit on an unpaid prepayment order; needs ConfirmOrder."
        requestOrderPrepaymentApproval(orderId: ID!): OrderPrepaymentApproval!
    }
`;
