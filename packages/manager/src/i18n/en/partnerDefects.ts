export default {
    breadcrumb: 'Data quality',
    title: 'Data quality',
    loadFailedTitle: 'The list could not load',
    loadFailedMessage: 'Try again in a moment.',
    noMatch: 'No rows match the filters.',
    tabs: {
        unmanaged: 'Partners without a manager',
        portalUsers: 'Portal users without a partner',
        taxId: 'Counterparties without a tax id',
        sites: 'Sites without an address or coordinates',
    },
    unmanaged: {
        hint: 'Active partners with no responsible manager. A manager with a limited scope sees the partners that have a counterparty in their scope. Open a partner to assign a manager; the ERP managers column shows who the ERP lists for its counterparties.',
        empty: 'Every partner in your scope has a manager.',
        noErpManagers: 'None',
        columns: {
            name: 'Partner',
            number: 'Number',
            group: 'Group',
            erpManagers: 'ERP managers',
            counterparties: 'Counterparties',
        },
    },
    portalUsers: {
        hint: 'Active portal users whose counterparty has no current partner. They keep working for now; link the counterparty to a partner. Open the counterparty to fix it.',
        empty: 'Every portal user belongs to a counterparty with a partner.',
        columns: {
            counterparty: 'Counterparty',
            group: 'Group',
            email: 'E-mail',
            name: 'Name',
            role: 'Role',
        },
    },
};
