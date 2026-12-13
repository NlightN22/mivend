export default {
    tabs: { lines: 'Plan lines', partners: 'Partners', products: 'Products' },
    columns: {
        customerTotal: 'Partner total',
        partner: 'Partner',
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
    partners: {
        search: 'Partner name…',
        empty: 'No partners in this composition.',
        hiddenCount: 'Partners outside your access: {n}. Their lines are counted but not named.',
        hidden: 'Partner outside your access',
    },
    products: {
        search: 'Partner, product or code…',
        empty: 'No products are frozen with a product territory.',
        about: {
            product: 'The partner and product pairs this plan covers, as the revision froze them.',
            primary:
                'Pairs carved out to product territories. All other products of the partners stay in this plan and are not listed.',
        },
    },
    factFailed: 'Could not load the fact.',
    loadFailedTitle: 'Could not load the composition',
    loadFailedMessage: 'Check the connection and try again.',
};
