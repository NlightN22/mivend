export default {
    title: 'Counterparty concentration, last 12 months',
    thresholds: 'Class thresholds: A up to {a} %, B up to {b} %, C the rest of net sales.',
    currencyTitle: 'Net sales by counterparty, {currency}',
    total: 'Ranked total',
    barLabel: 'Share of net sales by class, {currency}',
    class: { A: 'Class A', B: 'Class B', C: 'Class C' },
    classCounterparties: '{count} counterparty | {count} counterparties',
    columns: {
        rank: '#',
        counterparty: 'Counterparty',
        amount: 'Net sales',
        share: 'Share, %',
        cumulative: 'Cumulative, %',
        class: 'Class',
    },
    unnamed: 'Counterparty outside your visibility',
    cut: 'Only the top {shown} of {ranked} counterparties are listed; the class totals cover all {ranked}.',
    notPositive: 'Not ranked (zero or negative net sales): {count}.',
    empty: 'No sales in this period.',
    unresolved: 'Currencies that could not be identified are not shown: {list}.',
    caption:
        'Net sales (by documents, with VAT): sales minus returns plus corrections. Each currency is its own ranking.',
    state: {
        NOT_CONFIGURED: 'Sales analytics is not connected on this environment.',
        TOO_LARGE: 'Too many counterparties for one read; narrow your visibility.',
        UNAVAILABLE: 'Sales analytics does not answer now. Try again later.',
    },
};
