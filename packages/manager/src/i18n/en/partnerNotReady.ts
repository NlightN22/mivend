export default {
    hint: 'These active counterparties cannot have an order started for them. Fix the contract or the ERP id in the ERP; the list is read-only. Counterparties with orders in the last 12 months come first.',
    searchPlaceholder: 'Search by name',
    empty: 'Every active counterparty is ready for orders.',
    noMatch: 'No counterparties match the filters',
    loadFailedTitle: 'The list could not load',
    loadFailedMessage: 'Try again in a moment.',
    columns: {
        name: 'Counterparty',
        taxId: 'Tax id',
        partner: 'Partner',
        reason: 'Reason',
        lastOrder: 'Last order in 12 months',
        orders12: 'Orders in 12 months',
        hadOrders: 'Has orders in 12 months',
    },
    hadOrders: { true: 'Yes', false: 'No' },
    reason: {
        'no-usable-contract': 'No active credit contract with an organization',
        'counterparty-without-erp-id': 'No ERP id',
        unknown: 'Other problem',
    },
};
