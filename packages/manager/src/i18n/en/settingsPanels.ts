export default {
    priceTypeGaps: {
        columns: {
            counterparty: 'Counterparty',
            taxId: 'Tax id',
            reason: 'Reason',
            mainContract: 'Main contract',
        },
        filterPlaceholder: 'Name or tax id contains…',
        searchPlaceholder: 'Search counterparties…',
        empty: 'Every counterparty has a resolved price type',
        reasons: {
            'no-partner': 'Not linked to a partner, wholesale price applies',
            'price-type-not-set': 'Partner has no price type, wholesale price applies',
        },
    },
    orderCheckHealth: {
        loadFailed: 'Could not load ERP requirement counters',
        empty: 'No orders currently fail an ERP requirement.',
        orders: '{count} order | {count} orders',
        outOfDate: '{count} out of date',
    },
    erpReconciliation: {
        run: 'Run reconciliation now',
        summary: 'Checked {checked}, found {found}',
        summarySkipped: 'Checked {checked}, found {found} (skipped: {skipped})',
        runFailed: 'Reconciliation run failed',
        empty: 'No open ERP discrepancies',
        detected: '{message} · detected {date}',
    },
};
