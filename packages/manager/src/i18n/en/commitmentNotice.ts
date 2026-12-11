export default {
    shortfall: {
        title: 'Contract commitment is behind plan',
        message:
            'Commitment {commitment} of {counterparty} stands at {percent}% of the plan to date. A commitment is a minimum: reach out to the client.',
    },
    unreachable: {
        title: 'Contract commitment looks unreachable',
        message:
            'Commitment {commitment} of {counterparty} ({percent}% of the plan to date) cannot be met at the current pace. Decide the fate of the contract: set its limits to zero through a limit change request, or terminate it.',
    },
};
