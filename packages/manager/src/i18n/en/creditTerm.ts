export default {
    title: 'Payment term requests',
    days: '{n} d.',
    columns: {
        number: 'Number',
        createdAt: 'Created',
        customer: 'Counterparty',
        extraDays: 'Extra days',
        status: 'Status',
        decidedAt: 'Decided',
        justification: 'Justification',
    },
    status: {
        submitted: 'Pending',
        approved: 'Approved',
        rejected: 'Rejected',
        returned: 'Returned',
        cancelled: 'Cancelled',
    },
    views: {
        all: 'All',
        submitted: 'Pending',
        approved: 'Approved',
        rejected: 'Rejected',
    },
    list: {
        searchPlaceholder: 'Search by number',
        empty: 'No payment term requests',
        loadFailedTitle: 'Could not load the requests',
        loadFailedMessage: 'Try again in a moment.',
    },
    nav: 'Payment term requests',
};
