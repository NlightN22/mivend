import { createRouter, createWebHistory } from 'vue-router';
import { isMissingPermission, missingRightsQuery } from './permissions';
import { counterpartyCardRoutes } from './counterpartyCardRoutes';
import { counterpartyRegistryGuard } from './counterpartyRegistryGuard';
import { expiringRedirect } from './expiringRedirect';
import { useAuthStore } from '../stores/auth';
import {
    ERP_DOCUMENT_KINDS,
    ERP_DOCUMENT_PATHS,
    POWER_OF_ATTORNEY_PATH,
} from '../api/erpDocumentKinds';
import { BULK_PERMISSIONS } from '../components/bulk-operations/operationPermissions';

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        {
            path: '/login',
            component: () => import('../pages/auth/LoginPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/oidc/callback',
            component: () => import('../pages/auth/OidcCallbackPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/two-factor-recovery',
            component: () => import('../pages/auth/TwoFactorRecoveryPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            // Reached from the emailed reset link with no session yet, so this route must sit outside DefaultLayout, like /login
            path: '/set-password',
            component: () => import('../pages/auth/SetPasswordPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/',
            component: () => import('../layouts/DefaultLayout.vue'),
            children: [
                {
                    path: '',
                    name: 'dashboard',
                    component: () => import('../pages/dashboard/DashboardPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'orders',
                    name: 'orders',
                    component: () => import('../pages/orders/OrdersPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'orders/:code',
                    name: 'order-detail',
                    component: () => import('../pages/orders/OrderDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'proforma-invoices',
                    name: 'proformaInvoices',
                    component: () => import('../pages/proforma-invoices/ProformaInvoicesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'proforma-invoices/:id',
                    name: 'proforma-invoice-detail',
                    component: () =>
                        import('../pages/proforma-invoices/ProformaInvoiceDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'payments',
                    name: 'payments',
                    component: () => import('../pages/payments/PaymentsPage.vue'),
                    meta: { requiresAuth: true },
                },
                ...ERP_DOCUMENT_KINDS.map(kind => ({
                    path: ERP_DOCUMENT_PATHS[kind].slice(1),
                    name: `erp-documents-${kind}`,
                    component: () => import('../pages/erp-documents/ErpDocumentsPage.vue'),
                    props: { kind },
                    meta: { requiresAuth: true },
                })),
                {
                    path: POWER_OF_ATTORNEY_PATH.slice(1),
                    name: 'powers-of-attorney',
                    component: () => import('../pages/erp-documents/PowersOfAttorneyPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'documents/term-requests',
                    name: 'credit-term-requests',
                    component: () => import('../pages/credit-term/CreditTermRequestsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'settlements',
                    name: 'settlements',
                    component: () => import('../pages/settlements/SettlementsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'sales-plans',
                    name: 'sales-plans',
                    component: () => import('../pages/sales-plans/SalesPlansPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'sales-plans/new',
                    name: 'sales-plan-create',
                    component: () => import('../pages/sales-plans/SalesPlanCreatePage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'sales-plans/new-company',
                    redirect: '/sales-plans/new',
                },
                {
                    path: 'sales-plans/:id',
                    name: 'sales-plan-detail',
                    component: () => import('../pages/sales-plans/SalesPlanDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/partner-totals',
                    name: 'plan-partner-totals',
                    component: () => import('../pages/sales-plans/PlanTotalsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'partners',
                    name: 'partners',
                    component: () => import('../pages/partners/PartnersPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadPartners'] },
                },
                {
                    path: 'partners/new',
                    name: 'partner-create',
                    component: () => import('../pages/partners/PartnerCreatePage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['EditPartners', 'CreatePartner'],
                    },
                },
                {
                    path: 'partners/defects',
                    name: 'partner-defects',
                    component: () => import('../pages/partners/PartnerDefectsPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadPartners'] },
                },
                { path: 'partners/sync', redirect: '/settings/partner-sync' },
                {
                    path: 'partners/site-defects',
                    redirect: { path: '/partners/defects', query: { tab: 'sites' } },
                },
                {
                    path: 'partners/tax-id-defects',
                    redirect: { path: '/partners/defects', query: { tab: 'tax-id' } },
                },
                {
                    path: 'partners/:id',
                    name: 'partner-detail',
                    component: () => import('../pages/partners/PartnerPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadPartners'] },
                },
                {
                    path: 'partners/:id/commitments/:commitmentId',
                    name: 'partner-commitment',
                    component: () => import('../pages/partners/PartnerCommitmentPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadPartners'] },
                },
                {
                    path: 'commercial-terms',
                    name: 'commercial-terms-overview',
                    component: () =>
                        import('../pages/commercial-terms/CommercialTermsOverviewPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ReadCatalog'],
                    },
                },
                {
                    path: 'commercial-terms/rebates',
                    name: 'commercial-terms-rebates',
                    component: () => import('../pages/commercial-terms/RebateAgreementsPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAllPermissions: ['ReadRebate', 'ReadPartners'],
                    },
                },
                {
                    path: 'commercial-terms/rebates/settlements',
                    name: 'commercial-terms-rebate-settlements',
                    component: () => import('../pages/commercial-terms/RebateSettlementsPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAllPermissions: ['ReadRebate', 'ReadPartners'],
                    },
                },
                {
                    path: 'commercial-terms/rebate-programs',
                    name: 'commercial-terms-rebate-programs',
                    component: () => import('../pages/commercial-terms/RebateProgramsPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadRebate'] },
                },
                {
                    path: 'commercial-terms/rebate-programs/new',
                    name: 'commercial-terms-rebate-program-new',
                    component: () => import('../pages/commercial-terms/RebateProgramNewPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ManageRebateProgram'] },
                },
                {
                    path: 'commercial-terms/rebate-programs/:uuid',
                    name: 'commercial-terms-rebate-program',
                    component: () => import('../pages/commercial-terms/RebateProgramPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadRebate'] },
                },
                {
                    path: 'commercial-terms/rebate-agreements/new',
                    name: 'commercial-terms-rebate-agreement-new',
                    component: () => import('../pages/commercial-terms/RebateAgreementPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ManageRebateAgreement'] },
                },
                {
                    path: 'commercial-terms/rebate-agreements/:uuid',
                    name: 'commercial-terms-rebate-agreement',
                    component: () => import('../pages/commercial-terms/RebateAgreementPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAllPermissions: ['ReadRebate', 'ReadPartners'],
                    },
                },
                {
                    path: 'commercial-terms/rebate-settlements/:uuid',
                    name: 'commercial-terms-rebate-settlement',
                    component: () => import('../pages/commercial-terms/RebateSettlementPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAllPermissions: ['ReadRebate', 'ReadPartners'],
                    },
                },
                {
                    path: 'commercial-terms/templates',
                    name: 'commercial-terms-templates',
                    component: () => import('../pages/commercial-terms/MechanismTemplatesPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/print-templates',
                    name: 'commercial-terms-print-templates',
                    component: () => import('../pages/commercial-terms/PrintTemplatesPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadDocumentTemplate'] },
                },
                {
                    path: 'commercial-terms/templates/:uuid',
                    name: 'commercial-terms-template',
                    component: () => import('../pages/commercial-terms/MechanismTemplatePage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/compatibility',
                    name: 'commercial-terms-compatibility-list',
                    component: () => import('../pages/commercial-terms/CommercialPoliciesPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'compatibility',
                        policyPath: 'compatibility',
                    },
                },
                {
                    path: 'commercial-terms/compatibility/new',
                    name: 'commercial-terms-compatibility-new',
                    component: () => import('../pages/commercial-terms/CommercialPolicyPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'compatibility',
                        policyPath: 'compatibility',
                    },
                },
                {
                    path: 'commercial-terms/compatibility/:uuid',
                    name: 'commercial-terms-compatibility-card',
                    component: () => import('../pages/commercial-terms/CommercialPolicyPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'compatibility',
                        policyPath: 'compatibility',
                    },
                },
                {
                    path: 'commercial-terms/limits',
                    name: 'commercial-terms-limits-list',
                    component: () => import('../pages/commercial-terms/CommercialPoliciesPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'limit',
                        policyPath: 'limits',
                    },
                },
                {
                    path: 'commercial-terms/limits/new',
                    name: 'commercial-terms-limits-new',
                    component: () => import('../pages/commercial-terms/CommercialPolicyPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'limit',
                        policyPath: 'limits',
                    },
                },
                {
                    path: 'commercial-terms/limits/:uuid',
                    name: 'commercial-terms-limits-card',
                    component: () => import('../pages/commercial-terms/CommercialPolicyPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                        policyKind: 'limit',
                        policyPath: 'limits',
                    },
                },
                {
                    path: 'commercial-terms/authority',
                    redirect: '/commercial-terms/setup/authority',
                },
                {
                    path: 'commercial-terms/setup/authority',
                    name: 'commercial-terms-authority',
                    component: () =>
                        import('../pages/commercial-terms/CommercialAuthorityPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/setup/metrics',
                    name: 'commercial-terms-setup-metrics',
                    component: () => import('../pages/commercial-terms/SetupMetricsPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/setup/calculation',
                    name: 'commercial-terms-setup-calculation',
                    component: () => import('../pages/commercial-terms/SetupCalculationPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadRebate', 'ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/setup/financial',
                    name: 'commercial-terms-setup-financial',
                    component: () => import('../pages/commercial-terms/SetupFinancialPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialSettings'],
                    },
                },
                {
                    path: 'commercial-terms/slices',
                    name: 'commercial-terms-slices',
                    component: () => import('../pages/commercial-terms/ScopeSlicesPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialScope'],
                    },
                },
                {
                    path: 'commercial-terms/scope',
                    name: 'commercial-terms-scope',
                    component: () => import('../pages/commercial-terms/ScopeBuilderPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageCommercialScope'],
                    },
                },
                {
                    path: 'territories',
                    name: 'territories',
                    component: () => import('../pages/territories/TerritoriesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'territory-coverage',
                    name: 'territory-coverage',
                    component: () => import('../pages/territories/CoveragePage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'territory-product-coverage',
                    name: 'territory-product-coverage',
                    component: () => import('../pages/territories/ProductCoveragePage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'territory-gaps',
                    name: 'territory-gaps',
                    component: () => import('../pages/territories/TerritoryGapsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'territory-vacancies',
                    name: 'territory-vacancies',
                    component: () => import('../pages/territories/TerritoryVacanciesPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadTerritories'] },
                },
                {
                    path: 'territory-defects',
                    name: 'territory-defects',
                    component: () => import('../pages/territories/TerritoryDefectsPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadTerritories'] },
                },
                {
                    path: 'territories/new',
                    name: 'territory-create',
                    component: () => import('../pages/territories/TerritoryCreatePage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'territories/:id',
                    name: 'territory-detail',
                    component: () => import('../pages/territories/TerritoryPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'payments/:id',
                    name: 'payment-detail',
                    component: () => import('../pages/payments/PaymentDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'approvals',
                    name: 'approvals',
                    component: () => import('../pages/approvals/ApprovalsInboxPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'sites',
                    name: 'sites',
                    component: () => import('../pages/sites/SitesPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadPartners'] },
                },
                {
                    path: 'customers',
                    name: 'customers',
                    component: () => import('../pages/customers/CustomersPage.vue'),
                    meta: { requiresAuth: true },
                    beforeEnter: counterpartyRegistryGuard,
                },
                ...counterpartyCardRoutes,
                {
                    path: 'contracts',
                    name: 'contracts-register',
                    component: () => import('../pages/contracts/ContractsRegisterPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadCounterparty'] },
                },
                {
                    path: 'contracts/expiring',
                    name: 'contracts-expiring',
                    redirect: to => expiringRedirect(to),
                },
                {
                    path: 'contracts/:id',
                    name: 'contract-detail',
                    component: () => import('../pages/contracts/ContractDetailPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadCounterparty'] },
                },
                {
                    path: 'contracts/:id/commitments/:commitmentId/decision',
                    name: 'commitment-decision',
                    component: () => import('../pages/contracts/CommitmentDecisionPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ManageContracts'] },
                },
                {
                    path: 'commercial-terms/special-terms',
                    name: 'special-terms',
                    component: () => import('../pages/special-terms/SpecialTermsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'commercial-terms/special-terms/new',
                    name: 'special-terms-new',
                    component: () => import('../pages/special-terms/SpecialTermsFormPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['RequestDiscountGrantApproval'],
                    },
                },
                {
                    path: 'commercial-terms/special-terms/:id/edit',
                    name: 'special-terms-edit',
                    component: () => import('../pages/special-terms/SpecialTermsFormPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['RequestDiscountGrantApproval'],
                    },
                },
                {
                    path: 'commercial-terms/special-terms/:id',
                    name: 'special-terms-detail',
                    component: () => import('../pages/special-terms/SpecialTermsDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'commercial-terms/marketing',
                    name: 'marketing-activities',
                    component: () => import('../pages/marketing/MarketingActivitiesPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadCatalog'] },
                },
                {
                    path: 'commercial-terms/marketing/new',
                    name: 'marketing-activity-new',
                    component: () => import('../pages/marketing/MarketingActivityCreatePage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ManageMarketingActivity'],
                    },
                },
                {
                    path: 'commercial-terms/marketing/:id',
                    name: 'marketing-activity',
                    component: () => import('../pages/marketing/MarketingActivityPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadCatalog'] },
                },
                {
                    path: 'discounts',
                    name: 'discounts',
                    component: () => import('../pages/discounts/DiscountsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'notifications',
                    name: 'notifications',
                    component: () => import('../pages/notifications/NotificationsPage.vue'),
                    meta: { requiresAuth: true, title: 'Notifications' },
                },
                {
                    path: 'planning/kpis',
                    name: 'plan-kpis',
                    component: () => import('../pages/settings/PlanKpisPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/slice-sets',
                    name: 'slice-sets',
                    component: () => import('../pages/settings/SliceSetsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/slice-sets/:code',
                    name: 'slice-set-detail',
                    component: () => import('../pages/settings/SliceSetDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/models',
                    name: 'planning-models',
                    component: () => import('../pages/settings/PlanningModelsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/models/:id',
                    name: 'planning-model-detail',
                    component: () => import('../pages/settings/PlanningModelDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'planning/channels',
                    name: 'sales-channels',
                    component: () => import('../pages/settings/SalesChannelsPage.vue'),
                    meta: { requiresAuth: true },
                },
                { path: 'settings/plan-kpis', redirect: '/planning/kpis' },
                { path: 'settings/slice-sets', redirect: '/planning/slice-sets' },
                {
                    path: 'settings/slice-sets/:code',
                    redirect: to => `/planning/slice-sets/${to.params.code}`,
                },
                { path: 'settings/sales-channels', redirect: '/planning/channels' },
                {
                    path: 'settings',
                    component: () => import('../pages/settings/SettingsLayout.vue'),
                    children: [
                        { path: '', redirect: '/settings/roles' },
                        {
                            path: 'roles',
                            name: 'settings-roles',
                            component: () => import('../pages/settings/RolesListPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'roles/:code',
                            name: 'settings-role-detail',
                            component: () => import('../pages/settings/RoleDetailPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'users',
                            name: 'settings-users',
                            component: () => import('../pages/settings/UsersPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'position-roles',
                            name: 'settings-position-roles',
                            component: () => import('../pages/settings/PositionRolesPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'branches',
                            name: 'settings-branches',
                            component: () => import('../pages/settings/BranchSettingsPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'department-branch',
                            name: 'settings-department-branch',
                            component: () => import('../pages/settings/DepartmentBranchPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'visibility-grants',
                            name: 'settings-visibility-grants',
                            component: () => import('../pages/settings/VisibilityGrantsPage.vue'),
                            meta: {
                                requiresAuth: true,
                                requiresAnyPermission: [
                                    'ManageVisibilityGrants',
                                    'ManageAccessControl',
                                ],
                            },
                        },
                        {
                            path: 'unsorted',
                            name: 'settings-unsorted',
                            component: () => import('../pages/settings/UnsortedPage.vue'),
                            meta: {
                                requiresAuth: true,
                                requiresAnyPermission: [
                                    'ManageVisibilityGrants',
                                    'ManageAccessControl',
                                ],
                            },
                        },
                        {
                            path: 'price-type-gaps',
                            name: 'settings-price-type-gaps',
                            component: () => import('../pages/settings/PriceTypeGapsPage.vue'),
                            meta: {
                                requiresAuth: true,
                                requiresAnyPermission: ['ReadCounterparty'],
                            },
                        },
                        {
                            path: 'notifications',
                            name: 'settings-notifications',
                            component: () =>
                                import('../pages/settings/NotificationSettingsPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'organizations',
                            name: 'settings-organizations',
                            component: () => import('../pages/settings/OrganizationsPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'category-visibility',
                            name: 'settings-category-visibility',
                            component: () => import('../pages/settings/CategoryVisibilityPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'system-health',
                            name: 'settings-system-health',
                            component: () => import('../pages/settings/SystemHealthPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'data-drift',
                            name: 'settings-data-drift',
                            component: () => import('../pages/settings/DataDriftPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'erp-reconciliation',
                            name: 'settings-erp-reconciliation',
                            component: () => import('../pages/settings/ErpReconciliationPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'inbox-issues',
                            name: 'settings-inbox-issues',
                            component: () => import('../pages/settings/InboxIssuesPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'integration-health',
                            name: 'settings-integration-health',
                            component: () => import('../pages/settings/IntegrationHealthPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'outbound-problems',
                            name: 'settings-outbound-problems',
                            component: () => import('../pages/settings/OutboundProblemsPage.vue'),
                            meta: { requiresAuth: true },
                        },
                        {
                            path: 'partner-sync',
                            name: 'partner-sync',
                            component: () => import('../pages/partners/PartnerSyncPage.vue'),
                            meta: {
                                requiresAuth: true,
                                requiresAnyPermission: ['ManagePartnerStructure'],
                            },
                        },
                        {
                            path: 'check-policies',
                            name: 'settings-check-policies',
                            component: () => import('../pages/settings/CheckPoliciesPage.vue'),
                            meta: { requiresAuth: true },
                        },
                    ],
                },
                {
                    path: 'team',
                    name: 'team',
                    component: () => import('../pages/team/TeamPage.vue'),
                    meta: { requiresAuth: true, title: 'Team' },
                },
                {
                    path: 'team/:id',
                    name: 'manager-card',
                    component: () => import('../pages/team/ManagerCardPage.vue'),
                    meta: { requiresAuth: true, requiresAnyPermission: ['ReadManagerCard'] },
                },
                {
                    path: 'change-journal',
                    name: 'change-journal',
                    component: () => import('../pages/change-journal/ChangeJournalPage.vue'),
                    meta: {
                        requiresAuth: true,
                        requiresAnyPermission: ['ReadChangeJournal'],
                    },
                },
                {
                    path: 'bulk-operations',
                    name: 'bulk-operations',
                    component: () => import('../pages/bulk-operations/BulkOperationsPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Bulk operations',
                        requiresAnyPermission: BULK_PERMISSIONS,
                    },
                },
                {
                    path: 'bulk-operations/history',
                    name: 'bulk-operations-history',
                    component: () => import('../pages/bulk-operations/BulkHistoryPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Bulk operations history',
                        requiresAnyPermission: BULK_PERMISSIONS,
                    },
                },
                {
                    path: 'bulk-operations/counterparty-activation',
                    redirect: '/bulk-operations/counterparty-portal-access',
                },
                {
                    path: 'bulk-operations/activate-customers',
                    redirect: '/bulk-operations/counterparty-portal-access',
                },
                {
                    path: 'bulk-operations/:operation',
                    name: 'bulk-operation',
                    component: () => import('../pages/bulk-operations/BulkOperationWizardPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Bulk operation',
                        requiresAnyPermission: BULK_PERMISSIONS,
                    },
                },
                {
                    path: 'analytics',
                    name: 'analytics',
                    component: () => import('../pages/analytics/AnalyticsPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Analytics',
                        requiresAnyPermission: ['ReadAnalytics'],
                    },
                },
                {
                    path: 'analytics/fading-customers',
                    name: 'analytics-fading-customers',
                    component: () => import('../pages/analytics/FadingCustomersPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Fading customers',
                        requiresAllPermissions: ['ReadAnalytics', 'ReadTerritories'],
                    },
                },
                {
                    path: 'analytics/:report',
                    name: 'analytics-report',
                    component: () => import('../pages/analytics/AnalyticsReportPage.vue'),
                    meta: {
                        requiresAuth: true,
                        title: 'Analytics report',
                        requiresAnyPermission: ['ReadAnalytics'],
                    },
                },
                {
                    path: 'profile',
                    name: 'profile',
                    component: () => import('../pages/profile/ProfilePage.vue'),
                    meta: { requiresAuth: true },
                },
                ...[{ path: 'customers/new', titleKey: 'shell.comingSoon.newCustomer' }].map(
                    ({ path, titleKey }) => ({
                        path,
                        component: () => import('../pages/error/ComingSoonPage.vue'),
                        meta: { requiresAuth: true, titleKey },
                    }),
                ),
                {
                    path: 'no-access',
                    name: 'no-access',
                    component: () => import('../pages/error/NoAccessPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: ':pathMatch(.*)*',
                    component: () => import('../pages/error/NotFoundPage.vue'),
                },
            ],
        },
    ],
});

router.beforeEach(async (to, _from, next) => {
    const authStore = useAuthStore();
    await authStore.init();
    // Only a confirmed 'unauthenticated' redirects to /login; 'unknown' (checking, or network retries
    // exhausted) proceeds so a prolonged outage never bounces a valid session to login.
    if (to.meta.requiresAuth && authStore.authStatus === 'unauthenticated') {
        next({ path: '/login', query: { redirect: to.fullPath } });
    } else if (isMissingPermission(to.meta, authStore)) {
        next({ name: 'no-access', query: missingRightsQuery(to.meta, to.fullPath) });
    } else {
        next();
    }
});
