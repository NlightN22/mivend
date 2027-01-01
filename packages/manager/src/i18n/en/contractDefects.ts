export default {
    hint: 'Live contracts that break at least one rule: no term, expired but still live, closing blocked, no scan, scan not confirmed, organization, currency or manufacturer missing. Ending soon is the term filter. Fix the contract in the ERP or its card.',
    empty: 'No contract breaks a rule in your scope.',
    rule: {
        'no-term': 'No term',
        'expired-still-live': 'Expired, still live',
        'close-blocked': 'Closing blocked',
        'no-scan': 'No scan',
        'scan-unconfirmed': 'Scan not confirmed',
        'no-organization': 'No organization',
        'unknown-organization': 'Unknown organization',
        'no-currency': 'No currency',
        'brand-without-manufacturer': 'Brand without a manufacturer',
    },
    columns: {
        rule: 'Rules',
        number: 'Contract',
        partner: 'Partner',
        organization: 'Organization',
        termEnd: 'Term end',
        manager: 'Manager',
    },
};
