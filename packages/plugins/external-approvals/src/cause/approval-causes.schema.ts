import { gql } from 'graphql-tag';

export const approvalCausesSchema = gql`
    type OrderApprovalCause {
        "The approval kind, e.g. credit.limit-exceeded."
        approvalType: String!
        "Codes of the causes that still hold the approval (limit-exceeded, overdue); the client translates them."
        causes: [String!]!
    }

    extend type Query {
        "Open approvals of a visible order whose cause still remains (read-only; the recompute action closes the rest)."
        orderApprovalCauses(orderId: ID!): [OrderApprovalCause!]!
    }
`;
