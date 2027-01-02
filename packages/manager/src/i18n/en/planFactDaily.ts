export default {
    title: 'Plan against fact of the month',
    chartLabel: 'Cumulative shipments net of returns by day of the month, {currency}',
    line: 'Plan line',
    lineOption: '{name}, plan {number}',
    lineOptionBrands: '{name} ({brands}), plan {number}',
    factRow: 'Fact to date',
    paceRow: 'Planned pace',
    planLabel: 'Plan of the month',
    factLabel: 'Fact',
    attained: '{percent} % of the plan',
    empty: 'No shipments yet this month.',
    caption:
        'Shipments net of returns of your plan line since the first of the month, by day, against the straight-line pace to the monthly plan.',
    state: {
        NO_PLAN: 'You have no turnover plan for this month.',
        FORBIDDEN: 'The fact is not shown: the right to read analytics is missing.',
        UNSUPPORTED:
            'The day-by-day fact is not available for this plan line (its filter or territory cannot be cut by day).',
        HIDDEN: 'The fact is hidden: the customers of this line are outside your visibility.',
        UNAVAILABLE: 'The fact does not answer now. Try again later.',
    },
    failed: 'The plan against fact could not be loaded. Try again later.',
};
