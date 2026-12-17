export default {
    breadcrumb: 'Territories',
    title: 'Partner territory conflicts',
    hint: 'Partners whose counterparties sit in other territories of a channel than the territory of the partner itself. Their counterparties change territory when the partner territory becomes the source.',
    empty: 'No partner has counterparties outside its territory',
    loadFailedTitle: 'The conflicts could not load',
    loadFailedMessage: 'Try again in a moment.',
    territory: '{name} ({count})',
    columns: {
        partner: 'Partner',
        channel: 'Channel',
        member: 'Partner territory',
        territories: 'Territories of its counterparties (counterparties)',
    },
};
