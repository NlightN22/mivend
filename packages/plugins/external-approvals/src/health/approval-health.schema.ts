import { gql } from 'graphql-tag';

export const approvalHealthSchema = gql`
    type ExternalApprovalRequestCounts {
        queued: Int!
        sent: Int!
        accepted: Int!
        notRequired: Int!
        "Accepted by the service and still without a result."
        waiting: Int!
        approved: Int!
        rejected: Int!
        returned: Int!
        cancelled: Int!
        failed: Int!
    }

    type ExternalApprovalResultCounts {
        applied: Int!
        stale: Int!
        rejected: Int!
        "Results of another source's approvals; informational, never an error."
        foreign: Int!
        "Result rows that are errors (the single list lives in the result entity)."
        errors: Int!
    }

    enum ExternalApprovalProblemKind {
        FAILED_REQUEST
        WAITING_TOO_LONG
        NEEDS_MANAGER_DECISION
    }

    type ExternalApprovalProblem {
        kind: ExternalApprovalProblemKind!
        orderId: ID!
        orderCode: String!
        requestNumber: String
        httpStatus: Int
        "Stable approval reason code of an order awaiting a manager decision; null for other kinds."
        reasonCode: String
        "Last send error or the decision detail, as received, without the code."
        detail: String
        since: DateTime!
    }

    type ExternalApprovalHealth {
        requests: ExternalApprovalRequestCounts!
        results: ExternalApprovalResultCounts!
        oldestWaitingSeconds: Int
        problems: [ExternalApprovalProblem!]!
        "More problem rows exist than the list shows."
        problemsTruncated: Boolean!
    }

    extend type Query {
        "Approval requests sent versus results received, with the oldest problems (issue #425)."
        externalApprovalHealth: ExternalApprovalHealth!
    }
`;
