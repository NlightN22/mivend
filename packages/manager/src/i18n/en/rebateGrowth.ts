export default {
    title: 'Growth',
    hint: 'The rate of the highest growth step reached is paid on the turnover of each settlement interval. The base is read from sales after the interval ends and is not recalculated.',
    compareWith: 'Compare with',
    minimumBase: 'Minimum base, {currency}',
    minimumHint:
        'Optional. When the base turns out lower, this figure is used instead. With no base and no minimum there is no reward.',
    basePeriod: {
        'year-before': 'The same interval a year earlier',
        previous: 'The interval of the same length right before',
    },
    basePeriodUnknown: 'The earlier interval',
    scaleLegend: 'Growth steps',
    scaleHint:
        'Each step starts at a whole percent of growth over the base; its rate applies to the turnover of the interval.',
    threshold: 'Growth from, %',
    rate: 'Rate, %',
    step: 'Growth from {from}%: {rate}%',
    formula: 'Rate by growth over the base, paid on the turnover of the interval',
    source: 'Base: {period}',
    minimum: 'Minimum base {amount}',
    state: {
        unknown: 'The base is not known yet: it is fixed after the interval ends.',
        'no-base': 'There is no base to grow from: no reward for this interval.',
        fixed: 'Base {base} ({from} – {to}), fixed after the interval.',
    },
    growthSoFar: 'Growth over the base: {percent}%',
    settlementBase: 'Growth base',
    settlementBaseValue: '{base} for {from} – {to}, read {date}',
    settlementEffective: 'Used as the base: {base}',
    reread: 'Read the base again',
    rereadHint:
        'Replaces the fixed base with a fresh read of the same period before recalculating.',
};
