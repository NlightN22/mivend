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
        requestKind: {
            price_below_floor: 'Price below the minimum',
            discount_above_limit: 'Discount above the limit',
            discount_grant: 'Discount grant',
            credit_limit_exceeded: 'Credit limit',
            credit_term_extension: 'Payment term extension',
            contract_credit_change: 'Contract credit change',
            reservation: 'Reservation term',
            other: 'Other approval',
        },
        title: 'External approval',
        reason: 'Reason:',
        creditTrigger: {
            'limit-exceeded': 'Amount (credit limit exceeded)',
            overdue: 'Term (overdue debt)',
        },
        reasonCode: {
            REQUEST_FAILED: 'The approval request could not be delivered',
            APPROVAL_REJECTED: 'The approval was rejected',
            APPROVAL_RETURNED: 'The approval was returned for rework',
            APPROVAL_CANCELLED: 'The approval was cancelled',
            PRICE_BELOW_FLOOR:
                'A line price is below the allowed minimum. The order is held: change the order or cancel it.',
            FLOOR_PRODUCT_WITHOUT_ERP_ID:
                'A product on the order has no ERP identifier, so the price check cannot be requested. The order is held: ask for the product data to be fixed and change the order, or cancel it.',
            FLOOR_NO_MANAGER:
                'The price check cannot be requested because the counterparty has no assigned manager. The order is held: assign a manager and the order is sent for approval on its own, or change or cancel the order.',
            CREDIT_NO_MANAGER:
                'The credit limit is exceeded or the debt is overdue, but the counterparty has no assigned manager, so the approval cannot be requested. The order is held: assign a manager and the order is sent for approval on its own, or change or cancel the order.',
            DISCOUNT_ABOVE_LIMIT:
                'The discount on a line is above the limit of the employee who set it and was not approved. The order is held: change the order or cancel it.',
            DISCOUNT_PRODUCT_WITHOUT_ERP_ID:
                'A product with a manual discount has no ERP identifier, so the discount approval cannot be requested. The order is held: ask for the product data to be fixed and change the order, or cancel it.',
            DISCOUNT_NO_MANAGER:
                'The discount approval cannot be requested: the price was set by an account with no ERP identity and the counterparty has no assigned manager. The order is held: assign a manager and the order is sent for approval on its own, or change or cancel the order.',
        },
        notAccepted: 'The request was not accepted: {reason}',
        resend: 'Resend request',
        resent: 'Request resent',
        resendFailed: 'Could not resend the request',
        hintRequestRejected:
            'The approvals service did not accept the request. It is not retried on its own: fix the cause and resend it, or change or cancel the order.',
        requestsUnavailable:
            'Approval requests could not be loaded. A line held by an approval may not be marked.',
        retry: 'Retry',
        hintRequestFailed:
            'The approval request was not delivered. It stays held and is retried automatically; you can resend it now, change the order or cancel it.',
        hint: {
            AWAITING_APPROVAL: 'The order is not sent to the ERP until the approval arrives.',
            NEEDS_MANAGER_DECISION:
                'The approval did not pass or cannot be requested. Change the order or cancel it; it cannot be confirmed by hand.',
            APPROVED: 'The approval passed.',
        },
    },
    prepayment: {
        title: 'Credit limit for a prepayment order',
        hint: 'The order waits for payment. Without payment it can be sent only after the approvals service grants a credit limit.',
        request: 'Request a credit limit',
        requested: 'Credit limit requested',
        failed: 'Could not request a credit limit',
        state: {
            waiting: 'Waiting for the approvals service',
            approved: 'Credit limit approved',
            rejected: 'Credit limit rejected',
        },
    },
    list: {
        searchPlaceholder: 'Order or plan number',
        empty: 'No external approvals match your filters',
        noMatch: 'No external approvals match your filters',
        loadFailedTitle: 'Could not load external approvals',
        loadFailedMessage: 'Check the connection and try again.',
        openInService: 'Open in service',
        columns: {
            documentNumber: 'Order / plan',
            createdAt: 'Requested',
            type: 'Type',
            subject: 'Counterparty / department',
            state: 'State',
            link: 'Service',
        },
        views: {
            all: 'All',
            waiting: 'Waiting',
            approved: 'Approved',
            rejected: 'Rejected',
            returned: 'Returned',
            failed: 'Failed to send',
        },
        type: {
            order: 'Order',
            plan: 'Sales plan part',
            'plan-cancel': 'Sales plan cancellation',
            'slice-set': 'Slice set approval',
            reservation: 'Reservation term',
            unknown: 'Unknown',
        },
        state: {
            queued: 'Queued for sending',
            waiting: 'Waiting',
            approved: 'Approved',
            rejected: 'Rejected',
            returned: 'Returned',
            cancelled: 'Cancelled',
            failed: 'Failed to send',
            'not-required': 'Not required',
            unknown: 'Unknown',
        },
    },
};
