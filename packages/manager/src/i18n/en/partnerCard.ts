export default {
    structure: {
        notice: 'A partner is the commercial client: the owner, plans and credit control sit on it. A counterparty is a legal entity with its own tax id and KPP; the partner groups the counterparties that work together.',
        summary: {
            title: 'Structure summary',
            counterparties: 'Counterparties',
            users: 'Portal users',
            contracts: 'Contracts',
        },
        columns: {
            counterparty: 'Counterparty',
            taxId: 'Tax id / KPP',
            role: 'Role',
            users: 'Portal users',
            contracts: 'Contracts',
            status: 'Status',
        },
        status: { active: 'Active', closed: 'Closed' },
        changes: 'Changes in the structure',
    },
    overview: {
        quality: 'Data quality',
        credit: {
            title: 'Credit and payment',
            limit: 'Credit limit',
            term: 'Payment term',
            prepayment: 'No credit (prepayment)',
            details: 'Credit details',
        },
        portal: {
            title: 'Portal access',
            granted: 'Access granted',
            none: 'No access granted',
            users: '{n} portal users',
            noUsers: 'No portal users yet',
            manage: 'Manage access',
        },
        structure: {
            title: 'Partner structure',
            linked: 'Linked counterparties: {n}',
            name: 'Counterparty',
            taxId: 'Tax id / KPP',
            all: 'All counterparties ({n})',
        },
        sites: {
            title: 'Sites',
            linked: 'Linked sites: {n}',
            all: 'All sites ({n})',
            site: 'Site',
            check: 'Check',
        },
        events: {
            title: 'Recent events',
            all: 'All history',
            empty: 'No events yet.',
            loadFailed: 'The events could not load.',
        },
    },
};
