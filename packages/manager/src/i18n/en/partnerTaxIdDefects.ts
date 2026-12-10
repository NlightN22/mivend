export default {
    breadcrumb: 'Counterparties without a tax id',
    title: 'Counterparties without a valid tax id',
    hint: 'These counterparties are skipped when partners are built. Fix the tax id in the ERP; the list is read-only.',
    searchPlaceholder: 'Search by name',
    empty: 'Every counterparty has a valid tax id.',
    noMatch: 'No counterparties match the filters',
    loadFailedTitle: 'The list could not load',
    loadFailedMessage: 'Try again in a moment.',
    columns: {
        name: 'Counterparty',
        erpId: 'ERP id',
        taxId: 'Tax id',
        reason: 'Reason',
        group: 'Group',
        manager: 'Manager',
    },
    reason: {
        EMPTY: 'Empty',
        WRONG_LENGTH: 'Wrong length',
        REPEATED_DIGIT: 'Repeated digit',
        unknown: 'Other problem',
    },
};
