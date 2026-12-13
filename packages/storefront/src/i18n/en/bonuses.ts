export default {
    bonuses: {
        title: 'Bonuses',
        subtitle: 'Your bonus terms, the step reached and the history of calculated bonuses.',
        loadError: 'Could not load bonus data',
        empty: {
            title: 'No bonus programs yet',
            text: 'When a bonus agreement is published for your company, its terms and progress will appear here.',
        },
        agreement: 'Agreement {number}',
        status: {
            active: 'Active',
            suspended: 'Suspended',
            ended: 'Ended',
        },
        metric: {
            turnover: 'Turnover',
        },
        interval: {
            month: 'Monthly',
            quarter: 'Quarterly',
            'half-year': 'Every half-year',
            year: 'Yearly',
            end: 'At the end of the period',
        },
        terms: {
            metric: 'Counted on',
            interval: 'Settlement',
            goal: 'Goal',
            limit: 'Bonus cap',
        },
        progress: {
            title: 'Where you stand',
            unknown: 'The progress is not known yet: the data has not arrived. This is not zero.',
            belowFirst: 'The first step is not reached yet',
            step: 'Step {step} of {total}',
            nextRate: 'Rate at the next step: {rate}',
            top: 'The highest step is reached.',
            dataDate: 'Data as of {date}',
        },
        ladder: {
            title: 'Rate steps',
            from: 'from {amount}',
            reached: 'Reached',
            next: 'Next step',
        },
        settlements: {
            title: 'Settlements',
            empty: 'No settlements yet.',
            number: 'Settlement {number}',
            calculated: 'Calculated, not posted yet',
            posted: 'Posted',
            note: 'A calculated amount is not a payout: it is final only after posting.',
        },
    },
};
