import { gql } from 'graphql-tag';

export const externalApprovalListSchema = gql`
    type ExternalApprovalListItem {
        "The request uuid."
        id: ID!
        "order, plan or reservation (a manual reservation term of an order)."
        type: String!
        "Order id (orders and reservation terms) or sales plan id."
        documentId: ID
        "Order code or plan part number."
        documentNumber: String
        "Counterparty of an order, department of a plan part."
        subject: String
        requestNumber: String
        createdAt: DateTime!
        "queued, waiting, approved, rejected, returned, cancelled, not-required or failed."
        state: String!
        httpStatus: Int
        "For a failed request: rejected-body (the service refused the body, change the order) or retrying (delivery problem, retried)."
        failureKind: String
        "Card in the approvals service; null until the service has answered with an approval id."
        approvalUrl: String
        "Controls of a credit request: limit-exceeded (amount) and/or overdue (term); null for other kinds."
        creditTriggers: [String!]
        "Request kind of an order request (price.below-floor, credit.limit-exceeded, ...); null for other rows."
        approvalType: String
    }

    type ExternalApprovalList {
        items: [ExternalApprovalListItem!]!
        totalItems: Int!
    }

    "Filtered inside the caller's visible orders and sales plans; field names are a fixed whitelist."
    input ExternalApprovalFilterParameter {
        type: StringOperators
        documentId: StringOperators
        documentNumber: StringOperators
        subject: StringOperators
        createdAt: DateOperators
        state: StringOperators
        approvalId: StringOperators
        _and: [ExternalApprovalFilterParameter!]
        _or: [ExternalApprovalFilterParameter!]
    }

    input ExternalApprovalSortParameter {
        type: SortOrder
        documentNumber: SortOrder
        subject: SortOrder
        createdAt: SortOrder
        state: SortOrder
    }

    input ExternalApprovalListOptions {
        take: Int
        skip: Int
        filter: ExternalApprovalFilterParameter
        sort: ExternalApprovalSortParameter
    }

    extend type Query {
        "External approval requests of the orders and sales plans the caller can see (issue #435)."
        externalApprovals(options: ExternalApprovalListOptions): ExternalApprovalList!
    }
`;
