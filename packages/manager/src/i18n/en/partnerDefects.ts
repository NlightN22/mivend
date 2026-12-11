export default {
    breadcrumb: 'Data defects',
    title: 'Partner data defects',
    loadFailedTitle: 'The list could not load',
    loadFailedMessage: 'Try again in a moment.',
    tabs: {
        unmanaged: 'Partners without a manager',
        portalUsers: 'Portal users without a partner',
        taxId: 'Counterparties without a tax id',
    },
    unmanaged: {
        hint: 'Active partners with no responsible manager. A manager with a limited scope sees the partners that have a counterparty in their scope. Open a partner to assign a manager.',
        empty: 'Every partner in your scope has a manager.',
        columns: {
            name: 'Partner',
            number: 'Number',
            counterparties: 'Counterparties',
        },
    },
    portalUsers: {
        hint: 'Active portal users whose counterparty has no current partner. They keep working for now; link the counterparty to a partner. Open the counterparty to fix it.',
        empty: 'Every portal user belongs to a counterparty with a partner.',
        columns: {
            counterparty: 'Counterparty',
            email: 'E-mail',
            name: 'Name',
            role: 'Role',
        },
    },
};
