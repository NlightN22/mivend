export default {
    title: 'Sales dynamics',
    current: 'Current month',
    chartLabel: 'Net sales by month in {currency}',
    previous: 'Against last month',
    yearAgo: 'Against last year',
    newTurnover: 'New turnover',
    windowDays: '{month} 1-{n}',
    monthStyle: 'short',
    period: 'Period',
    periodMonths: '{n} months',
    brands: 'Brands',
    allBrands: 'All brands',
    brandsChosen: 'Brands: {n}',
    salesRow: 'Sales',
    legendBrands: '{years}, sum of the selected brands',
    axisThousand: '{n}K',
    axisMillion: '{n}M',
    incompleteMonth: 'The last month is the current one and is not complete yet.',
    empty: 'No sales in this period.',
    partial:
        'Some counterparties are outside your visibility, so the figures cover only the visible ones.',
    unresolved: 'Currencies that could not be identified are not shown: {list}.',
    captionDocuments:
        'Net sales (by documents, with VAT): sales minus returns plus corrections, by document date.',
    captionLines:
        'Revenue without VAT net of returns, of the selected brands only; it does not add up to the total of all sales.',
    brandSearch: 'Find a brand',
    state: {
        NOT_CONFIGURED: 'Sales analytics is not connected on this environment.',
        TOO_LARGE: 'Too many counterparties for one read; narrow the selection.',
        UNAVAILABLE: 'Sales analytics does not answer now. Try again later.',
    },
};
