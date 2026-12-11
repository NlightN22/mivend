export default {
    breadcrumb: 'Partner sync',
    title: 'Partner sync',
    hint: 'New counterparties of the chosen group get a partner automatically: a new partner, or the existing one they belong with. Conflicts go to review and are never merged.',
    loadFailedTitle: 'The settings could not load',
    loadFailedMessage: 'Try again in a moment.',
    state: {
        title: 'Current state',
        on: 'On for the group {group}',
        off: 'Off. No partners are created automatically.',
        lastRun:
            'Last run {at}: counterparties linked {written}, partners flagged for review {flagged}.',
        neverRun: 'No run has created or flagged anything yet.',
    },
    form: {
        title: 'Settings',
        group: 'Counterparty group',
        choose: 'Choose a group',
        subtree: 'The group means the whole subtree: every subgroup is included.',
        interval: 'Interval between runs, minutes',
        save: 'Save and turn on',
        turnOff: 'Turn off',
    },
    productionNote: 'Turning this on in production is the owner’s decision. Agree it first.',
    errors: {
        groupUnknown: 'The group does not exist or was deleted. Choose another one.',
        intervalInvalid: 'Enter a whole number of minutes from {min} to {max}.',
        failed: 'The settings were not saved. Try again.',
    },
};
