export default {
    title: 'Purchase commitments by brand',
    columns: {
        brand: 'Brand',
        target: 'Target',
        consumed: 'Consumed',
        remaining: 'Remaining',
        state: 'State',
    },
    wholeContract: 'Whole contract',
    category: 'Category {id}',
    noBrand: 'Brand not in the directory',
    commitments: '{n} commitment(s)',
    note: 'All live contracts of the counterparty, consumption net of returns. Remaining is the sum of what each commitment still lacks.',
    loadFailedTitle: 'The brand commitments could not load',
    loadFailedMessage: 'Try again in a moment.',
};
