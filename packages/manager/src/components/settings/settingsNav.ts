import { tr } from '../../utils/lazyLabels';

export interface SettingsNavItem {
    label: string;
    to: string;
}

export interface SettingsNavGroup {
    label: string;
    items: SettingsNavItem[];
}

interface SettingsNavEntry extends SettingsNavItem {
    // `label` is a settingsSystem.nav key. Same gate the page itself enforces; undefined means the page decides for itself.
    visible?: (has: (permission: string) => boolean) => boolean;
}

const canReadExchangeHealth = (has: (permission: string) => boolean): boolean =>
    has('ReadExchangeHealth') || has('ManageErpIntegration');

const EXCHANGE_HEALTH_ENTRIES: SettingsNavEntry[] = [
    { label: 'dataDrift', to: '/settings/data-drift', visible: canReadExchangeHealth },
    {
        label: 'erpReconciliation',
        to: '/settings/erp-reconciliation',
        visible: canReadExchangeHealth,
    },
    { label: 'inboxIssues', to: '/settings/inbox-issues', visible: canReadExchangeHealth },
    {
        label: 'integrationHealth',
        to: '/settings/integration-health',
        visible: canReadExchangeHealth,
    },
    {
        label: 'outboundProblems',
        to: '/settings/outbound-problems',
        visible: canReadExchangeHealth,
    },
];

const GROUPS: Array<{ label: string; entries: SettingsNavEntry[] }> = [
    {
        label: 'access',
        entries: [
            { label: 'roles', to: '/settings/roles', visible: has => has('ManageAccessControl') },
            {
                label: 'users',
                to: '/settings/users',
                visible: has => has('ManageAdministratorLifecycle'),
            },
            {
                label: 'positionRoles',
                to: '/settings/position-roles',
                visible: has => has('ManageAccessControl'),
            },
            {
                label: 'unsorted',
                to: '/settings/unsorted',
                visible: has => has('ManageVisibilityGrants') || has('ManageAccessControl'),
            },
            {
                label: 'visibilityGrants',
                to: '/settings/visibility-grants',
                visible: has => has('ManageVisibilityGrants') || has('ManageAccessControl'),
            },
        ],
    },
    {
        label: 'organization',
        entries: [
            {
                label: 'branches',
                to: '/settings/branches',
                visible: has => has('ManageAccessControl'),
            },
            {
                label: 'departmentBranch',
                to: '/settings/department-branch',
                visible: has => has('ManageAccessControl'),
            },
            {
                label: 'organizations',
                to: '/settings/organizations',
                visible: has => has('ManageAccessControl'),
            },
            {
                label: 'categoryVisibility',
                to: '/settings/category-visibility',
                visible: has => has('UpdateCatalog'),
            },
            {
                label: 'priceTypeGaps',
                to: '/settings/price-type-gaps',
                visible: has => has('ReadCounterparty'),
            },
        ],
    },
    {
        label: 'commercialTerms',
        entries: [
            {
                label: 'mechanismTemplates',
                to: '/settings/commercial-terms/templates',
                visible: has => has('ReadRebate') || has('ManageCommercialSettings'),
            },
            {
                label: 'compatibility',
                to: '/settings/commercial-terms/compatibility',
                visible: has => has('ManageCommercialSettings'),
            },
            {
                label: 'limits',
                to: '/settings/commercial-terms/limits',
                visible: has => has('ManageCommercialSettings'),
            },
            {
                label: 'scopeSlices',
                to: '/settings/commercial-terms/slices',
                visible: has => has('ManageCommercialScope'),
            },
            {
                label: 'scopeBuilder',
                to: '/settings/commercial-terms/scope',
                visible: has => has('ManageCommercialScope'),
            },
        ],
    },
    {
        label: 'system',
        entries: [
            {
                label: 'checkPolicies',
                to: '/settings/check-policies',
                visible: has => has('ManageCheckPolicies'),
            },
            {
                label: 'notifications',
                to: '/settings/notifications',
                visible: has => has('ReadSettings'),
            },
            {
                label: 'partnerSync',
                to: '/settings/partner-sync',
                visible: has => has('ManagePartnerStructure'),
            },
            {
                label: 'systemHealth',
                to: '/settings/system-health',
                visible: has => has('ManageAccessControl') || has('ManageErpIntegration'),
            },
            ...EXCHANGE_HEALTH_ENTRIES,
        ],
    },
];

export function buildSettingsNav(has: (permission: string) => boolean): SettingsNavGroup[] {
    return GROUPS.map(group => ({
        label: tr(`settingsSystem.nav.groups.${group.label}`),
        items: group.entries
            .filter(entry => !entry.visible || entry.visible(has))
            .map(({ label, to }) => ({ label: tr(`settingsSystem.nav.${label}`), to })),
    })).filter(group => group.items.length > 0);
}
