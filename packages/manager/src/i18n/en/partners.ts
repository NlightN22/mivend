export default {
    page: { breadcrumb: 'Partners', title: 'Partners' },
    create: { title: 'New partner' },
    list: {
        searchPlaceholder: 'Search by name',
        empty: 'No partners yet. Create the first one.',
        noMatch: 'No partners match the filters',
        loadFailedTitle: 'The partners could not load',
        loadFailedMessage: 'Try again in a moment.',
        create: 'Create partner',
        columns: {
            number: 'Number',
            name: 'Name',
            responsible: 'Manager',
            status: 'Status',
            counterparties: 'Counterparties',
            createdAt: 'Created',
        },
    },
    status: { active: 'Active', inactive: 'Inactive' },
    card: {
        number: 'Partner number {n}',
        notFound: 'Partner not found',
        back: 'Back to partners',
        loadFailedTitle: 'The partner could not load',
        loadFailedMessage: 'Try again in a moment.',
    },
    form: {
        counterparty: 'Counterparty',
        changeCounterparty: 'Change the counterparty',
        choose: 'Choose',
        save: 'Save',
        requisitesHint:
            'Tax id, addresses and bank details are kept on the counterparties, not on the partner.',
        submitFailed: 'The partner was not saved. Try again.',
    },
    counterparties: {
        title: 'Counterparties ({n})',
        empty: 'No counterparties yet. Find one below and add it.',
        inn: 'Tax id',
        kpp: 'KPP',
        since: 'since {date}',
        remove: 'Remove',
        addLabel: 'Add a counterparty',
        addPlaceholder: 'Name or tax id',
        add: 'Add',
        loadFailed: 'The counterparties could not load.',
        changeFailed: 'The change was not saved. Try again.',
    },
    errors: {
        counterpartyRequired: 'Choose the counterparty the partner starts with.',
        lastCounterparty:
            'A partner keeps at least one counterparty. Add another one before removing this one.',
        nameRequired: 'Enter the partner name.',
        responsibleOutOfScope:
            'The chosen manager is not in your team: pick yourself or somebody below you.',
        invalidStatus: 'Unknown partner status.',
        counterpartyLinked:
            'This counterparty already belongs to a partner. Remove it from there first.',
        counterpartyNotLinked: 'This counterparty does not belong to this partner.',
        forbidden: 'You do not have permission for this action.',
    },
};
