import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { actingRedirect } from './actingGate';
import { legalRedirect } from './legalGate';

export const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        {
            path: '/login',
            component: () => import('../pages/auth/LoginPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/legal-consent',
            component: () => import('../pages/auth/LegalConsentPage.vue'),
            meta: { layout: 'auth', requiresAuth: true },
        },
        {
            path: '/acting',
            component: () => import('../pages/acting/ActingEntryPage.vue'),
        },
        {
            path: '/two-factor-recovery',
            component: () => import('../pages/auth/TwoFactorRecoveryPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/set-password',
            component: () => import('../pages/auth/SetPasswordPage.vue'),
            props: { flow: 'reset' },
            meta: { layout: 'auth' },
        },
        {
            path: '/confirm-email',
            component: () => import('../pages/auth/ConfirmEmailPage.vue'),
            meta: { layout: 'auth' },
        },
        {
            path: '/verify',
            component: () => import('../pages/auth/SetPasswordPage.vue'),
            props: { flow: 'verify' },
            meta: { layout: 'auth' },
        },
        {
            path: '/',
            component: () => import('../layouts/DefaultLayout.vue'),
            children: [
                {
                    path: '',
                    component: () => import('../pages/home/HomePage.vue'),
                },
                {
                    path: 'catalog',
                    component: () => import('../pages/catalog/CatalogPage.vue'),
                },
                {
                    path: 'product/:slug',
                    component: () => import('../pages/catalog/ProductPage.vue'),
                },
                {
                    path: 'cart',
                    component: () => import('../pages/cart/CartPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'checkout',
                    component: () => import('../pages/checkout/CheckoutPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'orders',
                    component: () => import('../pages/orders/OrdersPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'orders/:id',
                    component: () => import('../pages/orders/OrderDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account',
                    component: () => import('../pages/account/AccountPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/trading-points',
                    component: () => import('../pages/account/TradingPointsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/terms',
                    component: () => import('../pages/commercial-terms/CommercialTermsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/balance',
                    component: () => import('../pages/account/BalancePage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/employees',
                    component: () => import('../pages/account/EmployeesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/bonuses',
                    component: () => import('../pages/bonuses/BonusesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/settings',
                    component: () => import('../pages/account/SettingsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'account/notifications',
                    component: () => import('../pages/account/AccountNotificationsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'payment-stub',
                    component: () => import('../pages/checkout/PaymentStubPage.vue'),
                },
                {
                    path: 'order-created',
                    component: () => import('../pages/checkout/OrderCreatedPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'payment-result',
                    component: () => import('../pages/checkout/PaymentResultPage.vue'),
                    meta: { requiresAuth: true },
                },
                { path: 'documents', redirect: '/returns' },
                {
                    path: 'returns',
                    component: () => import('../pages/returns/ReturnsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'contracts',
                    component: () => import('../pages/contracts/ContractsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'settlements',
                    component: () => import('../pages/settlements/SettlementDocumentsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'reconciliation-acts',
                    component: () => import('../pages/settlements/ReconciliationActsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'proforma-invoices',
                    component: () => import('../pages/proforma-invoices/ProformaInvoicesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'proforma-invoices/:id',
                    component: () =>
                        import('../pages/proforma-invoices/ProformaInvoiceDetailPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'proforma-invoices/:id/pay',
                    component: () =>
                        import('../pages/proforma-invoices/ProformaInvoicePayPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'favorites',
                    component: () => import('../pages/favorites/FavoritesPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'requests',
                    component: () => import('../pages/requests/RequestsPage.vue'),
                    meta: { requiresAuth: true },
                },
                {
                    path: 'legal/:kind',
                    component: () => import('../pages/legal/LegalDocumentPage.vue'),
                },
                {
                    path: 'terms',
                    component: () => import('../pages/terms/TermsPage.vue'),
                },
                {
                    path: 'access-denied',
                    component: () => import('../pages/error/AccessDeniedPage.vue'),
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
    // Only a confirmed 'unauthenticated' redirects to /login; 'unknown' lets navigation proceed,
    // so a prolonged server outage never logs out a still-valid session.
    if (to.meta.requiresAuth && authStore.authStatus === 'unauthenticated') {
        next({ path: '/login', query: { redirect: to.fullPath } });
        return;
    }
    const actingTarget = actingRedirect(to.path);
    if (actingTarget) {
        next(actingTarget);
        return;
    }
    const redirect = await legalRedirect(to.path, to.fullPath);
    if (redirect) next(redirect);
    else next();
});
