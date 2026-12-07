export default {
    breadcrumb: 'Analytics',
    title: 'Fading customers',
    hint: 'A work list, not a plan figure. Each customer is judged by its purchase cycle (net of returns, without VAT), as the analytics service counts it: its own gap between shipments, blended with the group cycle while there are few shipments. The longer the silence compared with the cycle, the closer to lost. Customers of your territories and your reporting team. The amount is for the last 90 days. A chosen assignee includes the whole team.',
    scope: 'Customers in your view: {n}. Only those with shipments are listed.',
    searchCustomer: 'Customer name or ERP id',
    noCustomers: 'No customers',
    failedTitle: 'The list could not load',
    failedMessage: 'Try again in a moment.',
    columns: {
        customer: 'Customer',
        territory: 'Territory',
        assignee: 'Assignee',
        lastShipment: 'Shipment',
        daysSince: 'Days',
        cycle: 'Cycle, d',
        shipmentDays: 'Shipment days',
        amount: 'Amount, 90 d',
        state: 'State',
    },
    cycleBasis: {
        OWN: 'own',
        HYBRID: 'blended',
        FALLBACK: 'group',
    },
    views: {
        all: 'All',
        FADING: 'Fading',
        LOST: 'Lost',
        NEW: 'New',
        ACTIVE: 'Active',
    },
    state: {
        FADING: 'Fading',
        LOST: 'Lost',
        NEW: 'New',
        ACTIVE: 'Active',
    },
    outcome: {
        NOT_CONFIGURED: {
            title: 'Analytics is not connected',
            message: 'The list is built by the analytics service, which is not set up here.',
        },
        TOO_LARGE: {
            title: 'Too many customers',
            message:
                'Your view is larger than the analytics service answers in one request. Narrow it with a filter.',
        },
        UNAVAILABLE: {
            title: 'Analytics is unavailable',
            message: 'The list is not shown rather than shown wrong. Try again in a moment.',
        },
    },
};
