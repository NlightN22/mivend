export default {
    tabs: { lines: 'Plan lines', customers: 'Counterparties', products: 'Products' },
    columns: {
        customerTotal: 'Counterparty total',
        customer: 'Counterparty',
        membership: 'Composition',
        amount: 'Plan',
        proposal: 'Proposal',
        fact: 'Fact',
        gap: 'Fact minus plan',
        product: 'Product',
        productCode: 'Code',
        productTerritory: 'Product territory',
        validFrom: 'From',
        validTo: 'Until',
    },
    membership: { member: 'Territory member', added: 'Added by a line' },
    customers: {
        search: 'Counterparty name…',
        empty: 'No counterparties in this composition.',
    },
    products: {
        search: 'Counterparty, product or code…',
        empty: 'No products are frozen with a product territory.',
        about: {
            product:
                'The counterparty and product pairs this plan covers, as the revision froze them.',
            primary:
                'Pairs carved out to product territories. All other products of the counterparties stay in this plan and are not listed.',
        },
    },
    factFailed: 'Could not load the fact.',
    loadFailedTitle: 'Could not load the composition',
    loadFailedMessage: 'Check the connection and try again.',
};
