export default {
    title: 'External approvals',
    intro: 'Approval requests sent to the external approvals service and the results received. Waiting means accepted by the service and still without a result.',
    requests: {
        queued: 'Queued',
        sent: 'Sent',
        waiting: 'Waiting',
        notRequired: 'Not required',
        approved: 'Approved',
        rejected: 'Rejected',
        returned: 'Returned',
        cancelled: 'Cancelled',
        failed: 'Failed',
    },
    resultsTitle: 'Results received:',
    resultsLine:
        'applied {applied}, stale {stale}, rejected {rejected}, other sources {foreign} (not an error)',
    oldestWaiting: 'Oldest waiting request:',
    truncated: 'More problems exist than the list shows; the oldest are listed.',
    noProblems: 'No problems.',
    columns: { order: 'Order', kind: 'Problem', detail: 'Details', since: 'Since' },
    problem: {
        FAILED_REQUEST: 'Request failed',
        WAITING_TOO_LONG: 'Waiting too long',
        NEEDS_MANAGER_DECISION: 'Needs a manager decision',
        UNKNOWN: 'Unknown',
    },
    state: {
        NOT_REQUIRED: 'Not required',
        AWAITING_APPROVAL: 'Awaiting approval',
        NEEDS_MANAGER_DECISION: 'Needs a manager decision',
        APPROVED: 'Approved',
        UNKNOWN: 'Unknown',
    },
    order: {
        title: 'External approval',
        reason: 'Reason:',
        reasonCode: {
            MANAGER_OVERRIDE: 'Approved by a manager without the external approval',
        },
        hint: {
            AWAITING_APPROVAL: 'The order is not sent to the ERP until the approval arrives.',
            NEEDS_MANAGER_DECISION: 'The approval did not pass; decide what to do with the order.',
            APPROVED: 'The approval passed.',
        },
    },
};
