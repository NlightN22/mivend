export default {
    title: 'Top partners, last 12 months',
    chartLabel: 'Net sales of the top partners by month, {currency}',
    currencyTitle: 'Net sales by partner, {currency}',
    columns: { rank: '#', partner: 'Partner', amount: 'Net sales, 12 months', share: 'Share, %' },
    ranked: 'Partners with sales: {count}. The chart shows the top {shown}.',
    empty: 'No partner sales in this period.',
    partial:
        'Some counterparties of your partners are outside your visibility, so the figures count only the visible ones.',
    incompleteMonth: 'The last month is the current one and is not complete yet.',
    unresolved: 'Currencies that could not be identified are not shown: {list}.',
    caption:
        'Net sales (by documents, with VAT): sales minus returns plus corrections. Each sale belongs to the partner the counterparty is linked to now, by the current partner of the counterparty. Each currency is its own ranking.',
    state: {
        NOT_CONFIGURED: 'Sales analytics is not connected on this environment.',
        TOO_LARGE: 'Too many partners or counterparties for one read; narrow your visibility.',
        UNAVAILABLE: 'Sales analytics does not answer now. Try again later.',
    },
};
