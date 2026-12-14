import type { RouteRecordRaw } from 'vue-router';

const card = () => import('../pages/customers/CustomerDetailPage.vue');

// /customers/:id is stored by external services, so it stays; the card moves itself under its partner.
// No partner right on the nested route: the page sends such a viewer to the standalone card.
export const counterpartyCardRoutes: RouteRecordRaw[] = [
    {
        path: 'customers/:id',
        name: 'customer-detail',
        component: card,
        props: route => ({ counterpartyId: String(route.params.id) }),
        meta: { requiresAuth: true },
    },
    {
        path: 'partners/:id/counterparties/:counterpartyId',
        name: 'partner-counterparty',
        component: card,
        props: route => ({
            counterpartyId: String(route.params.counterpartyId),
            routePartnerId: String(route.params.id),
        }),
        meta: { requiresAuth: true },
    },
];
