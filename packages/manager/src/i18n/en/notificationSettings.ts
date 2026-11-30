export default {
    title: 'Notifications',
    hint: 'Each notification type is sent from its enabling date. Without a date nothing of that type is sent. Clearing the date stops new sends and does not close tasks that are already open.',
    empty: 'No notification types are registered yet',
    loadFailed: 'Could not load the notification types. Check the connection and try again.',
    saveFailed: 'The date could not be saved. Try again.',
    dateLabel: 'Enabling date',
    sentFrom: 'Sent from {date}',
    notSent: 'Not sent: no enabling date',
    clear: 'Clear date',
    types: {
        territory: {
            unassigned: {
                label: 'Heads: counterparties without a territory',
                description:
                    'A daily task for the head of each department listing counterparties that have no territory in a channel.',
            },
        },
    },
};
