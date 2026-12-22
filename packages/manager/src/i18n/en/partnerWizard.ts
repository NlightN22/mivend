export default {
    fromCounterparty: 'Create partner',
    steps: { counterparty: 'Counterparty', sites: 'Sites', confirm: 'Confirm' },
    counterparty: {
        erpHint:
            'Counterparties are created in the ERP and arrive here by themselves. Choose one that has no partner yet.',
        noMatches: 'No counterparties match.',
        alreadyLinked: 'Already belongs to partner',
        linkedHidden: 'Already belongs to a partner outside your scope',
        taxIdBad: 'No valid tax id',
        taxIdOk: 'Tax id is valid',
    },
    sites: {
        own: 'Sites of the counterparty',
        ownHint: 'They join the partner automatically.',
        ownEmpty: 'This counterparty has no sites.',
        extra: 'Other sites',
        remove: 'Remove',
        skipWarning:
            'A partner without a site appears in Data quality. You can continue and add sites later.',
    },
    confirm: {
        managerPlaceholder: 'Choose the responsible manager',
        selfResponsible: 'You become the responsible manager of this partner.',
        create: 'Create partner',
    },
    checklist: { title: 'Readiness', ready: 'Everything is ready. The partner can be created.' },
    issues: {
        counterpartyRequired: 'Choose a counterparty.',
        counterpartyLinked: 'The chosen counterparty already belongs to a partner.',
        taxIdInvalid: 'The counterparty has no valid tax id. Fix it in the ERP first.',
        noSites: 'The partner has no site yet. It will appear in Data quality.',
        nameRequired: 'Enter the partner name.',
        managerRequired: 'Choose the responsible manager.',
    },
    errors: { tooManySites: 'Too many sites for one creation. Link the rest on the partner card.' },
    submitFailed: 'The partner was not created. Your entries are kept, try again.',
};
