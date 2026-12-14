import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const adminApiMock = vi.fn();
vi.mock('../../api/client', async () => {
    const actual = await vi.importActual<typeof import('../../api/client')>('../../api/client');
    return { ...actual, adminApi: (...args: unknown[]) => adminApiMock(...args) };
});
const granted = new Set<string>();
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({
        hasPermission: (name: string) => granted.has(name),
        administrator: null,
    }),
}));
vi.mock('../../api/discounts', () => ({ fetchExpiringDiscountGrants: vi.fn() }));
vi.mock('../../api/team', () => ({ fetchDepartments: vi.fn().mockResolvedValue([]) }));
vi.mock('../../api/notifications', () => ({ fetchNotifications: vi.fn() }));
vi.mock('../../api/integration-health', () => ({ fetchFailedIntegrationInboxEvents: vi.fn() }));

import { fetchDashboardData } from '../../api/dashboard';
import { getDashboardKpiCards } from '../../api/dashboard-config';
import { fetchExpiringDiscountGrants } from '../../api/discounts';
import { useDashboard } from '../../composables/useDashboard';

const ORDERS = {
    activeOrders: { totalItems: 7 },
    activeOrdersLast24h: { totalItems: 2 },
    awaitingShipment: { totalItems: 3 },
    overdue: { totalItems: 1 },
    recentOrdersList: { items: [] },
};
const CLIENTS = { counterpartySummary: { totalCount: 40 }, unassignedCounterpartyCount: 4 };
const TASK = (id: string, createdAt: string): Record<string, unknown> => ({
    approvalId: `ap-${id}`,
    taskId: `t-${id}`,
    title: `Approval ${id}`,
    createdAt,
    cardUrl: `https://hub.example.com/approvals/ap-${id}`,
});
const DEFAULT_WORK = {
    available: true,
    items: [TASK('1', '2026-12-01T10:00:00.000Z'), TASK('2', '2026-12-02T10:00:00.000Z')],
    nextCursor: null as string | null,
};
let workAnswer: typeof DEFAULT_WORK = DEFAULT_WORK;

function answer(failing: string[] = []): void {
    adminApiMock.mockImplementation(async (document: { toString(): string }) => {
        const text = document.toString();
        const name = ['DashboardOrders', 'DashboardClients', 'DashboardWorkTasks'].find(n =>
            text.includes(`query ${n}`),
        );
        if (name && failing.includes(name)) throw new Error('You are not currently authorized');
        if (name === 'DashboardOrders') return ORDERS;
        if (name === 'DashboardClients') return CLIENTS;
        return { myWorkTasks: workAnswer };
    });
}

describe('fetchDashboardData', () => {
    beforeEach(() => {
        adminApiMock.mockReset();
        workAnswer = DEFAULT_WORK;
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('returns every section when all queries succeed', async () => {
        answer();
        const { data, failed } = await fetchDashboardData();
        expect(failed).toEqual({});
        expect(data).toMatchObject({
            activeOrdersCount: 7,
            myClientsCount: 40,
            unassignedClientsCount: 4,
            pendingApprovalsCount: 2,
        });
    });

    it('keeps the other sections and reports the one whose query rejected', async () => {
        answer(['DashboardClients']);
        const { data, failed } = await fetchDashboardData();
        expect(Object.keys(failed)).toEqual(['clients']);
        expect(failed.clients).toContain('not currently authorized');
        expect(data.activeOrdersCount).toBe(7);
        expect(data.pendingApprovalsCount).toBe(2);
        expect(data.myClientsCount).toBe(0);
    });

    it('does not throw when every query rejects', async () => {
        answer(['DashboardOrders', 'DashboardClients', 'DashboardWorkTasks']);
        const { failed } = await fetchDashboardData();
        expect(Object.keys(failed).sort()).toEqual(['approvals', 'clients', 'orders']);
    });

    it('feeds the approvals card and the panel from the Work tasks of the user, newest first', async () => {
        answer();
        const { data } = await fetchDashboardData();
        expect(data.workApprovalsAvailable).toBe(true);
        expect(data.pendingApprovalsCount).toBe(2);
        expect(data.pendingApprovalsMore).toBe(false);
        expect(data.recentApprovals.map(a => a.taskId)).toEqual(['t-2', 't-1']);
        expect(data.recentApprovals[0].cardUrl).toBe('https://hub.example.com/approvals/ap-2');
        expect(adminApiMock).toHaveBeenCalledWith(expect.stringContaining('myWorkTasks'));
    });

    it('marks a further page instead of capping silently', async () => {
        workAnswer = {
            available: true,
            items: [TASK('1', '2026-12-01T10:00:00.000Z')],
            nextCursor: 'c2',
        };
        answer();
        expect((await fetchDashboardData()).data.pendingApprovalsMore).toBe(true);
    });

    it('shows no block and no error when the approvals service is not configured', async () => {
        workAnswer = { available: false, items: [], nextCursor: null };
        answer();
        const { data, failed } = await fetchDashboardData();
        expect(failed).toEqual({});
        expect(data.workApprovalsAvailable).toBe(false);
    });

    it('reports the approvals section as failed when the query rejects', async () => {
        answer(['DashboardWorkTasks']);
        const { failed } = await fetchDashboardData();
        expect(failed.approvals).toContain('not currently authorized');
    });

    it('drops the approvals card when the user has no Work block', () => {
        const card = getDashboardKpiCards('manager').find(c => c.key === 'pending-approvals');
        expect(card?.available?.({ workApprovalsAvailable: false } as never)).toBe(false);
    });

    it('shows the same pending approvals card to managers and to approvers', () => {
        for (const role of ['manager', 'department-head', 'general-director', 'security-officer'])
            expect(
                getDashboardKpiCards(role).map(c => c.key),
                role,
            ).toContain('pending-approvals');
    });

    it('gives the operator no pending approvals card', () => {
        expect(getDashboardKpiCards('operator').map(c => c.key)).not.toContain('pending-approvals');
    });

    it('lets each KPI card be dropped by the section it depends on', () => {
        const sectionsOf = (registry: boolean): string[] =>
            [
                ...new Set(
                    getDashboardKpiCards('general-director', false, registry).map(c => c.section),
                ),
            ].sort();
        expect(sectionsOf(true)).toEqual(['approvals', 'clients', 'orders']);
        // Without partners and the registry right there is no list the clients card could open.
        expect(sectionsOf(false)).toEqual(['approvals', 'orders']);
    });
});

describe('useDashboard', () => {
    beforeEach(() => {
        setActivePinia(createPinia());
        granted.clear();
        granted.add('ReadOrder');
        adminApiMock.mockReset();
        workAnswer = DEFAULT_WORK;
        vi.mocked(fetchExpiringDiscountGrants).mockReset();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('still renders data when the expiring-discounts query rejects, and retry clears the failure', async () => {
        answer(['DashboardWorkTasks']);
        vi.mocked(fetchExpiringDiscountGrants).mockRejectedValue(new Error('boom'));
        const dashboard = useDashboard();
        await dashboard.load();
        expect(dashboard.data.value?.activeOrdersCount).toBe(7);
        expect(Object.keys(dashboard.failedSections.value)).toEqual(['approvals']);
        expect(dashboard.expiringDiscounts.value).toEqual([]);
        expect(dashboard.loading.value).toBe(false);

        answer();
        vi.mocked(fetchExpiringDiscountGrants).mockResolvedValue({ items: [], totalItems: 0 });
        await dashboard.load();
        expect(dashboard.failedSections.value).toEqual({});
    });

    it('loads no sales data for a user without the order right', async () => {
        granted.clear();
        const dashboard = useDashboard();
        await dashboard.load();
        expect(adminApiMock).not.toHaveBeenCalled();
        expect(fetchExpiringDiscountGrants).not.toHaveBeenCalled();
        expect(dashboard.data.value).toBeNull();
        expect(dashboard.failedSections.value).toEqual({});
        expect(dashboard.loading.value).toBe(false);
    });
});
