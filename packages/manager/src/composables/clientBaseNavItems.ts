export interface ClientBaseNavItem {
    key: string;
    label: string;
    path: string;
    icon: string;
}

// The "Client base" group, in the order people work: each entry is gated by the right behind its page.
export function clientBaseNavItems(
    has: (permission: string) => boolean,
    t: (key: string) => string,
): ClientBaseNavItem[] {
    const partners = has('ReadPartners');
    return [
        ...(partners
            ? [{ key: 'partners', label: t('shell.nav.partners'), path: '/partners' }]
            : []),
        // The counterparty list is an entry only for people who cannot open partners.
        ...(!partners && has('ReadCustomer')
            ? [{ key: 'customers', label: t('shell.nav.customers'), path: '/customers' }]
            : []),
        ...(partners ? [{ key: 'sites', label: t('shell.nav.sites'), path: '/sites' }] : []),
        ...(partners
            ? [
                  {
                      key: 'dataQuality',
                      label: t('shell.nav.dataQuality'),
                      path: '/partners/defects',
                  },
              ]
            : []),
    ].map(item => ({ ...item, icon: item.key }));
}
