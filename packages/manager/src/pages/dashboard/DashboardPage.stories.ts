import type { Meta, StoryObj } from '@storybook/vue3';
import { router } from '../../router';
import { registerMock } from '../../../.storybook/graphql-mock-registry';
import DashboardPage from './DashboardPage.vue';

const meta: Meta<typeof DashboardPage> = {
    title: 'Pages/Dashboard/DashboardPage',
    component: DashboardPage,
    tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof DashboardPage>;

function mockDashboardData(): void {
    registerMock('DashboardOrders', () => ({
        activeOrders: { totalItems: 12 },
        activeOrdersLast24h: { totalItems: 3 },
        awaitingShipment: { totalItems: 5 },
        overdue: { totalItems: 1 },
        recentOrdersList: {
            items: [
                {
                    code: 'ORD-101',
                    state: 'PaymentAuthorized',
                    orderPlacedAt: new Date().toISOString(),
                    createdAt: new Date().toISOString(),
                    totalWithTax: 450000,
                    currencyCode: 'RUB',
                    customer: { firstName: 'Ivan', lastName: 'Petrov' },
                },
                {
                    code: 'ORD-102',
                    state: 'PaymentSettled',
                    orderPlacedAt: new Date(Date.now() - 86400000 * 4).toISOString(),
                    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
                    totalWithTax: 129000,
                    currencyCode: 'RUB',
                    customer: { firstName: 'Olga', lastName: 'Sidorova' },
                },
            ],
        },
    }));
    registerMock('DashboardClients', () => ({
        counterpartySummary: { totalCount: 34 },
        unassignedCounterpartyCount: 2,
    }));
    registerMock('DashboardApprovals', () => ({
        waiting: { totalItems: 3 },
        recent: {
            items: [
                {
                    id: '1',
                    type: 'order',
                    documentId: '101',
                    documentNumber: '1001',
                    subject: 'Customer 123',
                    createdAt: new Date().toISOString(),
                    state: 'waiting',
                },
            ],
        },
    }));
}

export const Default: Story = {
    loaders: [
        async () => {
            mockDashboardData();
            await router.push('/');
        },
    ],
    render: () => ({
        components: { DashboardPage },
        template: '<DashboardPage />',
    }),
};

export const Empty: Story = {
    loaders: [
        async () => {
            registerMock('DashboardOrders', () => ({
                activeOrders: { totalItems: 0 },
                activeOrdersLast24h: { totalItems: 0 },
                awaitingShipment: { totalItems: 0 },
                overdue: { totalItems: 0 },
                recentOrdersList: { items: [] },
            }));
            registerMock('DashboardClients', () => ({
                counterpartySummary: { totalCount: 0 },
                unassignedCounterpartyCount: 0,
            }));
            registerMock('DashboardApprovals', () => ({
                waiting: { totalItems: 0 },
                recent: { items: [] },
            }));
            await router.push('/');
        },
    ],
    render: () => ({
        components: { DashboardPage },
        template: '<DashboardPage />',
    }),
};
