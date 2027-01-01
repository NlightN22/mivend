export default {
    title: 'Sales dynamics',
    current: 'Current month',
    previous: 'Against last month',
    yearAgo: 'Against the same month a year ago',
    noBase: 'no base',
    chartTitle: 'Net sales by month, {currency}',
    chartLabel: 'Net sales by month in {currency}',
    legendCurrent: 'Last 12 months',
    legendYearAgo: 'Same months a year ago',
    legendTrend: 'Trend, 3 months',
    empty: 'No sales in this period.',
    partial:
        'Some counterparties are outside your visibility, so the figures cover only the visible ones.',
    unresolved: 'Currencies that could not be identified are not shown: {list}.',
    captionDocuments:
        'Net sales (by documents, with VAT): sales minus returns plus corrections, by document date.',
    captionLines:
        'Revenue without VAT net of returns, of the selected brands only; it does not add up to the total of all sales.',
    brandHint:
        'Split the chart by brand (up to 50 brands). The figure above always stays the total of all sales.',
    brandSearch: 'Find a brand',
    state: {
        NOT_CONFIGURED: 'Sales analytics is not connected on this environment.',
        TOO_LARGE: 'Too many counterparties for one read; narrow the selection.',
        UNAVAILABLE: 'Sales analytics does not answer now. Try again later.',
    },
};
