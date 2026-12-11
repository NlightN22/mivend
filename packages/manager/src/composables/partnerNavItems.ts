export interface PartnerNavItem {
    key: string;
    label: string;
    path: string;
}

// The partners area entries, gated by the right behind their pages.
export function partnerNavItems(
    has: (permission: string) => boolean,
    t: (key: string) => string,
): PartnerNavItem[] {
    const sync = has('ManagePartnerStructure')
        ? [{ key: 'partnerSync', label: t('shell.nav.partnerSync'), path: '/partners/sync' }]
        : [];
    if (!has('ReadPartners')) return sync;
    return [
        { key: 'partners', label: t('shell.nav.partners'), path: '/partners' },
        { key: 'siteDefects', label: t('shell.nav.siteDefects'), path: '/partners/site-defects' },
        {
            key: 'taxIdDefects',
            label: t('shell.nav.taxIdDefects'),
            path: '/partners/tax-id-defects',
        },
        ...sync,
    ];
}
