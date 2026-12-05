export default {
    tabs: { lines: 'Plan lines', customers: 'Customers', products: 'Products' },
    columns: {
        customerTotal: 'Customer total',
        customer: 'Customer',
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
        search: 'Customer name…',
        empty: 'No customers in this composition.',
    },
    products: {
        search: 'Customer, product or code…',
        empty: 'No products are frozen with a product territory.',
        about: {
            product: 'The customer and product pairs this plan covers, as the revision froze them.',
            primary:
                'Pairs carved out to product territories. All other products of the customers stay in this plan and are not listed.',
        },
    },
    factFailed: 'Could not load the fact.',
    loadFailedTitle: 'Could not load the composition',
    loadFailedMessage: 'Check the connection and try again.',
};
