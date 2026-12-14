export interface CommercialTermsTab {
    key: string;
    path: string;
    // Null means the page opens for anyone who may open another page of the section.
    right: string | null;
    labelKey: string;
    icon: string;
    group?: 'rebates';
}

export interface CommercialTermsCreateEntry {
    key: string;
    path: string;
    right: string;
    labelKey: string;
}

export const COMMERCIAL_TERMS_ROOT = '/commercial-terms';
export const REBATE_AGREEMENT_NEW_PATH = '/commercial-terms/rebate-agreements/new';

// One entry per page of the "Commercial terms" section; the sidebar, the phone menu and the page tabs read this list.
export const COMMERCIAL_TERMS_TABS: readonly CommercialTermsTab[] = [
    {
        key: 'overview',
        path: COMMERCIAL_TERMS_ROOT,
        right: null,
        labelKey: 'commercialTerms.tabs.overview',
        icon: 'dashboard',
    },
    {
        key: 'specialTerms',
        path: '/commercial-terms/special-terms',
        right: 'ReadCatalog',
        labelKey: 'commercialTerms.tabs.specialTerms',
        icon: 'discounts',
    },
    {
        key: 'rebates',
        path: '/commercial-terms/rebates',
        right: 'ReadRebate',
        labelKey: 'commercialTerms.tabs.rebates',
        icon: 'rebates',
        group: 'rebates',
    },
    {
        key: 'programs',
        path: '/commercial-terms/rebate-programs',
        right: 'ReadRebate',
        labelKey: 'commercialTerms.tabs.programs',
        icon: 'rebates',
        group: 'rebates',
    },
    {
        key: 'rebateSettlements',
        path: '/commercial-terms/rebates/settlements',
        right: 'ReadRebate',
        labelKey: 'commercialTerms.tabs.rebateSettlements',
        icon: 'settlements',
        group: 'rebates',
    },
    {
        key: 'marketing',
        path: '/commercial-terms/marketing',
        right: 'ReadCatalog',
        labelKey: 'commercialTerms.tabs.marketing',
        icon: 'discounts',
    },
];

export const COMMERCIAL_TERMS_CREATE: readonly CommercialTermsCreateEntry[] = [
    {
        key: 'specialTerms',
        path: '/commercial-terms/special-terms/new',
        right: 'RequestDiscountGrantApproval',
        labelKey: 'commercialTerms.create.specialTerms',
    },
    {
        key: 'rebateAgreement',
        path: REBATE_AGREEMENT_NEW_PATH,
        right: 'ManageRebateAgreement',
        labelKey: 'commercialTerms.create.rebateAgreement',
    },
    {
        key: 'rebateProgram',
        path: '/commercial-terms/rebate-programs/new',
        right: 'ManageRebateAgreement',
        labelKey: 'commercialTerms.create.rebateProgram',
    },
    {
        key: 'marketing',
        path: '/commercial-terms/marketing/new',
        right: 'RequestDiscountGrantApproval',
        labelKey: 'commercialTerms.create.marketing',
    },
];

export function visibleCommercialTermsTabs(
    has: (permission: string) => boolean,
): CommercialTermsTab[] {
    const pages = COMMERCIAL_TERMS_TABS.filter(tab => tab.right !== null && has(tab.right));
    if (pages.length === 0) return [];
    return COMMERCIAL_TERMS_TABS.filter(tab => tab.right === null || has(tab.right));
}

export function visibleCommercialTermsCreate(
    has: (permission: string) => boolean,
): CommercialTermsCreateEntry[] {
    return COMMERCIAL_TERMS_CREATE.filter(entry => has(entry.right));
}

export function commercialTermsHome(has: (permission: string) => boolean): string | null {
    return visibleCommercialTermsTabs(has)[0]?.path ?? null;
}
