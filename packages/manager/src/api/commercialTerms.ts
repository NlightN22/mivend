export interface CommercialTermsTab {
    key: string;
    path: string;
    right: string;
    labelKey: string;
    icon: string;
}

// One entry per page of the "Commercial terms" section; the sidebar, the phone menu and the page tabs read this list.
export const COMMERCIAL_TERMS_TABS: readonly CommercialTermsTab[] = [
    {
        key: 'rebates',
        path: '/commercial-terms/rebates',
        right: 'ReadRebate',
        labelKey: 'commercialTerms.tabs.rebates',
        icon: 'rebates',
    },
    {
        key: 'rebateSettlements',
        path: '/commercial-terms/rebates/settlements',
        right: 'ReadRebate',
        labelKey: 'commercialTerms.tabs.rebateSettlements',
        icon: 'settlements',
    },
];

export function visibleCommercialTermsTabs(
    has: (permission: string) => boolean,
): CommercialTermsTab[] {
    return COMMERCIAL_TERMS_TABS.filter(tab => has(tab.right));
}

export function commercialTermsHome(has: (permission: string) => boolean): string | null {
    return visibleCommercialTermsTabs(has)[0]?.path ?? null;
}
