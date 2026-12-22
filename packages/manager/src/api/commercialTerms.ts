export interface CommercialTermsTab {
    key: string;
    path: string;
    // Null means no single right is required; `anyRight` then decides.
    right: string | null;
    // Needed besides `right`: the page shows partners or clients.
    alsoRight?: string;
    // Open with any one of these rights, besides `right`.
    anyRight?: readonly string[];
    labelKey: string;
    icon: string;
    group?: 'rebates';
}

export interface CommercialSetupTab {
    key: string;
    path: string;
    right: string | null;
    anyRight?: readonly string[];
    labelKey: string;
}

export interface CommercialTermsCreateEntry {
    key: string;
    path: string;
    right: string;
    alsoRight?: string;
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
        anyRight: ['ReadRebate', 'ReadCatalog'],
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
        alsoRight: 'ReadPartners',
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
        alsoRight: 'ReadPartners',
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
    {
        key: 'setup',
        path: '/commercial-terms/templates',
        right: null,
        anyRight: [
            'ReadRebate',
            'ManageCommercialSettings',
            'ManageCommercialScope',
            'ReadDocumentTemplate',
        ],
        labelKey: 'commercialTerms.tabs.setup',
        icon: 'settings',
    },
];

const TEMPLATE_READERS = ['ReadRebate', 'ManageCommercialSettings'] as const;

// The pages inside the Setup tab, in the order people work; each opens with its own right.
export const COMMERCIAL_SETUP_TABS: readonly CommercialSetupTab[] = [
    {
        key: 'templates',
        path: '/commercial-terms/templates',
        right: null,
        anyRight: TEMPLATE_READERS,
        labelKey: 'commercialTerms.setup.templates',
    },
    {
        key: 'metrics',
        path: '/commercial-terms/setup/metrics',
        right: null,
        anyRight: TEMPLATE_READERS,
        labelKey: 'commercialTerms.setup.metrics',
    },
    {
        key: 'slices',
        path: '/commercial-terms/slices',
        right: 'ManageCommercialScope',
        labelKey: 'commercialTerms.setup.slices',
    },
    {
        key: 'scope',
        path: '/commercial-terms/scope',
        right: 'ManageCommercialScope',
        labelKey: 'commercialTerms.setup.scope',
    },
    {
        key: 'compatibility',
        path: '/commercial-terms/compatibility',
        right: 'ManageCommercialSettings',
        labelKey: 'commercialTerms.setup.compatibility',
    },
    {
        key: 'financial',
        path: '/commercial-terms/setup/financial',
        right: 'ManageCommercialSettings',
        labelKey: 'commercialTerms.setup.financial',
    },
    {
        key: 'limits',
        path: '/commercial-terms/limits',
        right: 'ManageCommercialSettings',
        labelKey: 'commercialTerms.setup.limits',
    },
    {
        key: 'authority',
        path: '/commercial-terms/setup/authority',
        right: null,
        anyRight: TEMPLATE_READERS,
        labelKey: 'commercialTerms.setup.authority',
    },
    {
        key: 'calculation',
        path: '/commercial-terms/setup/calculation',
        right: null,
        anyRight: TEMPLATE_READERS,
        labelKey: 'commercialTerms.setup.calculation',
    },
    {
        key: 'printTemplates',
        path: '/commercial-terms/print-templates',
        right: 'ReadDocumentTemplate',
        labelKey: 'commercialTerms.setup.printTemplates',
    },
];

export function visibleCommercialSetupTabs(
    has: (permission: string) => boolean,
): CommercialSetupTab[] {
    return COMMERCIAL_SETUP_TABS.filter(
        tab => (tab.right === null || has(tab.right)) && (!tab.anyRight || tab.anyRight.some(has)),
    );
}

export function isCommercialSetupPath(path: string): boolean {
    return COMMERCIAL_SETUP_TABS.some(tab => path === tab.path || path.startsWith(`${tab.path}/`));
}

export const COMMERCIAL_TERMS_CREATE: readonly CommercialTermsCreateEntry[] = [
    {
        key: 'specialTerms',
        alsoRight: 'ReadCounterparty',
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
        right: 'ManageRebateProgram',
        labelKey: 'commercialTerms.create.rebateProgram',
    },
    {
        key: 'marketing',
        path: '/commercial-terms/marketing/new',
        right: 'ManageMarketingActivity',
        labelKey: 'commercialTerms.create.marketing',
    },
];

export function visibleCommercialTermsTabs(
    has: (permission: string) => boolean,
): CommercialTermsTab[] {
    const open = (tab: CommercialTermsTab): boolean =>
        (tab.right === null || has(tab.right)) &&
        (!tab.alsoRight || has(tab.alsoRight)) &&
        (!tab.anyRight || tab.anyRight.some(has));
    if (!COMMERCIAL_TERMS_TABS.some(tab => tab.key !== 'overview' && open(tab))) return [];
    const setupHome = visibleCommercialSetupTabs(has)[0]?.path;
    return COMMERCIAL_TERMS_TABS.filter(tab => open(tab) && (tab.key !== 'setup' || setupHome)).map(
        tab => (tab.key === 'setup' && setupHome ? { ...tab, path: setupHome } : tab),
    );
}

export function commercialTermsCreateEntries(
    has: (permission: string) => boolean,
): (CommercialTermsCreateEntry & { allowed: boolean })[] {
    return COMMERCIAL_TERMS_CREATE.map(entry => ({
        ...entry,
        allowed: has(entry.right) && (!entry.alsoRight || has(entry.alsoRight)),
    }));
}

export function commercialTermsHome(has: (permission: string) => boolean): string | null {
    return visibleCommercialTermsTabs(has)[0]?.path ?? null;
}
