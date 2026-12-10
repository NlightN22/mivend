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
    if (!has('ReadPartners')) return [];
    return [
        { key: 'partners', label: t('shell.nav.partners'), path: '/partners' },
        { key: 'siteDefects', label: t('shell.nav.siteDefects'), path: '/partners/site-defects' },
        {
            key: 'taxIdDefects',
            label: t('shell.nav.taxIdDefects'),
            path: '/partners/tax-id-defects',
        },
    ];
}
