import { computed, ComputedRef, type Ref } from 'vue';
import { i18n } from '../i18n';
import type { AppSidebarItem, AppMobileNavItem, AppMobileSheetItem } from '@mivend/ui-kit';
import {
    ERP_DOCUMENT_KINDS,
    ERP_DOCUMENT_PATHS,
    POWER_OF_ATTORNEY_PATH,
} from '../api/erpDocumentKinds';
import { useAuthStore } from '../stores/auth';
import { CHANGE_JOURNAL_LABELS } from '../components/change-journal/changeJournalLabels';
import { canOpenBulkOperations } from '../components/bulk-operations/operationUi';
import { systemSettingsPath } from '../components/layout/userMenuItems';

// Navigation entries of the default layout, gated by the same permissions as the pages they open.
export interface UseNavItems {
    menuItems: ComputedRef<AppSidebarItem[]>;
    mobileNavItems: ComputedRef<AppMobileNavItem[]>;
    moreSheetItems: ComputedRef<AppMobileSheetItem[]>;
}

export function useNavItems(approvalsBadgeCount: Ref<number>): UseNavItems {
    const t = (key: string): string => i18n.global.t(key);
    const authStore = useAuthStore();

    // Order per docs/manager-portal-ui-concept.md.
    const menuItems = computed<AppSidebarItem[]>(() => {
        // Proforma invoices are gated on the same permissions as their visible* queries.
        const sales = authStore.hasPermission('ReadOrder');
        const documents: AppSidebarItem[] = sales
            ? [{ label: t('shell.nav.orders'), path: '/orders', icon: 'orders' }]
            : [];
        if (authStore.hasPermission('ReadProformaInvoice'))
            documents.push({
                label: t('shell.nav.proformaInvoices'),
                path: '/proforma-invoices',
                icon: 'proformaInvoices',
            });
        if (sales)
            documents.push({
                label: t('shell.nav.discounts'),
                path: '/discounts',
                icon: 'discounts',
            });
        // The ERP document lists are gated like their visible* queries (the order right).
        if (authStore.hasPermission('ReadOrder'))
            for (const kind of ERP_DOCUMENT_KINDS)
                documents.push({
                    label: t(`erpDocuments.${kind}.title`),
                    path: ERP_DOCUMENT_PATHS[kind],
                    icon: kind,
                });
        if (authStore.hasPermission('ReadCounterparty'))
            documents.push({
                label: t('erpDocuments.powerOfAttorney.title'),
                path: POWER_OF_ATTORNEY_PATH,
                icon: 'powerOfAttorney',
            });
        // Gated like the creditTermExtensionRequestList query.
        if (authStore.hasPermission('RequestCreditTermApproval'))
            documents.push({
                label: t('creditTerm.nav'),
                path: '/documents/term-requests',
                icon: 'approvals',
            });
        if (authStore.hasPermission('ManageContracts'))
            documents.push({
                label: t('contracts.expiring.nav'),
                path: '/contracts/expiring',
                icon: 'documents',
            });
        // Settlements are gated like their visibleSettlementDocuments query.
        const settlements: AppSidebarItem[] = authStore.hasPermission('ReadSettlementDocument')
            ? [{ label: t('shell.nav.settlements'), path: '/settlements', icon: 'settlements' }]
            : [];
        const planning: AppSidebarItem[] = [
            ...(authStore.hasPermission('ReadSalesPlans')
                ? [{ label: t('shell.nav.salesPlans'), path: '/sales-plans', icon: 'salesPlans' }]
                : []),
            ...(authStore.hasPermission('ReadSalesPlans') &&
            authStore.hasPermission('ReadTerritories')
                ? [
                      {
                          label: t('shell.nav.planTotals'),
                          path: '/planning/customer-totals',
                          icon: 'planTotals',
                      },
                  ]
                : []),
            ...(authStore.hasPermission('ReadSalesPlans')
                ? [
                      {
                          label: t('shell.nav.planKpis'),
                          path: '/planning/kpis',
                          icon: 'planKpis',
                      },
                      {
                          label: t('shell.nav.sliceSets'),
                          path: '/planning/slice-sets',
                          icon: 'sliceSets',
                      },
                  ]
                : []),
            ...(authStore.hasPermission('ManageSalesChannels')
                ? [
                      {
                          label: t('shell.nav.salesChannels'),
                          path: '/planning/channels',
                          icon: 'salesChannels',
                      },
                  ]
                : []),
            ...(authStore.hasPermission('ReadTerritories')
                ? [
                      {
                          label: t('shell.nav.territories'),
                          path: '/territories',
                          icon: 'territories',
                      },
                      {
                          label: t('shell.nav.territoryCoverage'),
                          path: '/territory-coverage',
                          icon: 'territoryCoverage',
                      },
                      {
                          label: t('shell.nav.territoryProductCoverage'),
                          path: '/territory-product-coverage',
                          icon: 'territoryProductCoverage',
                      },
                  ]
                : []),
        ];
        const items: AppSidebarItem[] = [
            { label: t('shell.nav.dashboard'), path: '/', icon: 'dashboard' },
            ...(authStore.hasPermission('ReadCustomer')
                ? [{ label: t('shell.nav.customers'), path: '/customers', icon: 'customers' }]
                : []),
            ...(authStore.hasPermission('ReadPartners')
                ? [{ label: t('shell.nav.partners'), path: '/partners', icon: 'partners' }]
                : []),
            ...(documents.length
                ? [{ label: t('shell.nav.documents'), icon: 'documents', children: documents }]
                : []),
            ...settlements,
            ...(planning.length
                ? [{ label: t('shell.nav.planning'), icon: 'planning', children: planning }]
                : []),
            ...(sales
                ? [
                      {
                          label: t('shell.nav.approvals'),
                          path: '/approvals',
                          icon: 'approvals',
                          badgeCount: approvalsBadgeCount.value,
                      },
                      { label: t('shell.nav.team'), path: '/team', icon: 'team' },
                  ]
                : []),
        ];
        if (canOpenBulkOperations(authStore.hasPermission)) {
            items.push({
                label: t('shell.nav.bulkOperations'),
                path: '/bulk-operations',
                icon: 'bulkOperations',
            });
        }
        if (authStore.hasPermission('ReadAnalytics'))
            items.push({ label: t('shell.nav.analytics'), path: '/analytics', icon: 'analytics' });
        if (authStore.hasPermission('ReadChangeJournal'))
            items.push({
                label: CHANGE_JOURNAL_LABELS.pageTitle,
                path: '/change-journal',
                icon: 'changeJournal',
            });
        // Permission-gated (ManageAccessControl), not a role allowlist: granting it in Vendure admin
        // needs no manager-portal code change.
        const settingsPath = systemSettingsPath(authStore.hasPermission);
        if (settingsPath)
            items.push({
                label: t('shell.nav.systemSettings'),
                path: settingsPath,
                icon: 'settings',
            });
        return items;
    });

    // Must be computed, not a plain array: the async onMounted badge update would never reach
    // the rendered badge (a literal freezes badgeCount at first script setup).
    const mobileNavItems = computed<AppMobileNavItem[]>(() => {
        const sales = authStore.hasPermission('ReadOrder');
        const items: AppMobileNavItem[] = [
            { key: 'dashboard', label: t('shell.nav.dashboard'), path: '/', icon: 'home' },
        ];
        if (authStore.hasPermission('ReadCustomer'))
            items.push({
                key: 'customers',
                label: t('shell.nav.customers'),
                path: '/customers',
                icon: 'customers',
            });
        if (sales)
            items.push(
                { key: 'orders', label: t('shell.nav.orders'), path: '/orders', icon: 'orders' },
                {
                    key: 'approvals',
                    label: t('shell.nav.approvals'),
                    path: '/approvals',
                    icon: 'approvals',
                    badgeCount: approvalsBadgeCount.value,
                },
            );
        items.push({ key: 'more', label: t('shell.nav.more'), icon: 'more' });
        return items;
    });

    // Same permission gates as the desktop sidebar (menuItems) — the sheet must never offer a
    // route the current admin's permissions would just have the underlying query/mutation reject.
    const moreSheetItems = computed<AppMobileSheetItem[]>(() => {
        const items: AppMobileSheetItem[] = [];
        if (authStore.hasPermission('ReadProformaInvoice'))
            items.push({
                key: 'proformaInvoices',
                label: t('shell.nav.proformaInvoices'),
                path: '/proforma-invoices',
            });
        if (authStore.hasPermission('ReadOrder'))
            items.push({ key: 'discounts', label: t('shell.nav.discounts'), path: '/discounts' });
        if (authStore.hasPermission('ReadOrder'))
            for (const kind of ERP_DOCUMENT_KINDS)
                items.push({
                    key: kind,
                    label: t(`erpDocuments.${kind}.title`),
                    path: ERP_DOCUMENT_PATHS[kind],
                });
        if (authStore.hasPermission('ReadCounterparty'))
            items.push({
                key: 'powerOfAttorney',
                label: t('erpDocuments.powerOfAttorney.title'),
                path: POWER_OF_ATTORNEY_PATH,
            });
        if (authStore.hasPermission('ReadSettlementDocument'))
            items.push({
                key: 'settlements',
                label: t('shell.nav.settlements'),
                path: '/settlements',
            });
        if (authStore.hasPermission('ReadSalesPlans'))
            items.push({
                key: 'salesPlans',
                label: t('shell.nav.salesPlans'),
                path: '/sales-plans',
            });
        if (authStore.hasPermission('ReadSalesPlans') && authStore.hasPermission('ReadTerritories'))
            items.push({
                key: 'planTotals',
                label: t('shell.nav.planTotals'),
                path: '/planning/customer-totals',
            });
        if (authStore.hasPermission('ReadSalesPlans'))
            items.push({ key: 'planKpis', label: t('shell.nav.planKpis'), path: '/planning/kpis' });
        if (authStore.hasPermission('ReadSalesPlans'))
            items.push({
                key: 'sliceSets',
                label: t('shell.nav.sliceSets'),
                path: '/planning/slice-sets',
            });
        if (authStore.hasPermission('ManageSalesChannels'))
            items.push({
                key: 'salesChannels',
                label: t('shell.nav.salesChannels'),
                path: '/planning/channels',
            });
        if (authStore.hasPermission('ReadTerritories'))
            items.push({
                key: 'territories',
                label: t('shell.nav.territories'),
                path: '/territories',
            });
        if (authStore.hasPermission('ReadTerritories'))
            items.push({
                key: 'territoryCoverage',
                label: t('shell.nav.territoryCoverage'),
                path: '/territory-coverage',
            });
        if (authStore.hasPermission('ReadTerritories'))
            items.push({
                key: 'territoryProductCoverage',
                label: t('shell.nav.territoryProductCoverage'),
                path: '/territory-product-coverage',
            });
        if (authStore.hasPermission('ReadPartners'))
            items.push({ key: 'partners', label: t('shell.nav.partners'), path: '/partners' });
        if (authStore.hasPermission('ReadOrder'))
            items.push({ key: 'team', label: t('shell.nav.team'), path: '/team' });
        if (authStore.hasPermission('ReadAnalytics'))
            items.push({ key: 'analytics', label: t('shell.nav.analytics'), path: '/analytics' });
        if (authStore.hasPermission('ReadChangeJournal'))
            items.push({
                key: 'changeJournal',
                label: CHANGE_JOURNAL_LABELS.pageTitle,
                path: '/change-journal',
            });
        const settingsPath = systemSettingsPath(authStore.hasPermission);
        if (settingsPath)
            items.push({
                key: 'settings',
                label: t('shell.nav.systemSettings'),
                path: settingsPath,
            });
        return items;
    });

    return { menuItems, mobileNavItems, moreSheetItems };
}
