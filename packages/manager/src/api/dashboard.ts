import { adminApi } from './client';
import { tr } from '../utils/lazyLabels';
import { describeWorkTask, type WorkTask } from './workTaskLabels';
import {
    DashboardClientsDocument,
    DashboardOrdersDocument,
    DashboardPartnersDocument,
    DashboardWorkTasksDocument,
    type DashboardOrdersQuery,
} from './generated/graphql';

export type RecentOrder = DashboardOrdersQuery['recentOrdersList']['items'][number];
export type SubmittedApproval = WorkTask;

export interface ActivityItem {
    id: string;
    text: string;
    at: string;
}

// The counterparty is who the order is for; an ERP-originated order's portal customer is only a technical account.
export function orderClientName(
    order: Pick<RecentOrder, 'customer' | 'counterparty'>,
): string | null {
    if (order.counterparty?.shortName) return order.counterparty.shortName;
    return order.customer ? `${order.customer.firstName} ${order.customer.lastName}` : null;
}

// No unified activity/event log exists yet, so this is a best-effort merge of recent orders
// and the approvals waiting for the user in the Work service, not a real feed.
export function buildActivityFeed(
    orders: RecentOrder[],
    approvals: SubmittedApproval[],
    limit = 6,
): ActivityItem[] {
    const orderItems: ActivityItem[] = orders
        .filter(order => order.orderPlacedAt)
        .map(order => ({
            id: `order-${order.code}`,
            text: tr('dashboardParts.activity.orderPlaced', {
                code: order.code,
                customer: orderClientName(order) ?? tr('dashboardParts.activity.aCustomer'),
            }),
            at: order.orderPlacedAt as string,
        }));

    const approvalItems: ActivityItem[] = approvals
        .filter(approval => approval.createdAt)
        .map(approval => ({
            id: `approval-${approval.taskId}`,
            text: tr('dashboardParts.activity.approvalWaiting', {
                title: describeWorkTask(approval, tr),
            }),
            at: approval.createdAt as string,
        }));

    return [...orderItems, ...approvalItems]
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .slice(0, limit);
}

export type DashboardSection = 'orders' | 'clients' | 'approvals';

export interface DashboardData {
    activeOrdersCount: number;
    activeOrdersPlacedLast24h: number;
    awaitingShipmentCount: number;
    overdueCount: number;
    myClientsCount: number;
    unassignedClientsCount: number;
    recentOrders: RecentOrder[];
    workApprovalsAvailable: boolean;
    pendingApprovalsCount: number;
    pendingApprovalsMore: boolean;
    recentApprovals: SubmittedApproval[];
}

export interface DashboardLoadResult {
    data: DashboardData;
    // Sections whose query rejected; their fields in `data` are empty defaults, not real zeros.
    failed: Partial<Record<DashboardSection, string>>;
}

// Vendure has no overdue state or SLA field: awaiting shipment is approximated as PaymentSettled
// and overdue as such orders placed more than 3 days ago.
const IN_PROGRESS_STATES_EXCLUDED = ['AddingItems', 'Draft', 'Cancelled', 'Delivered'];
const OVERDUE_AFTER_DAYS = 3;

async function fetchOrdersSection(noReserveCodes: string[]): Promise<Partial<DashboardData>> {
    const now = new Date();
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const overdueBefore = new Date(
        now.getTime() - OVERDUE_AFTER_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();
    const result = await adminApi(DashboardOrdersDocument, {
        excludedStates: IN_PROGRESS_STATES_EXCLUDED,
        excludedErpStatuses: noReserveCodes,
        since24h,
        overdueBefore,
    });
    return {
        activeOrdersCount: result.activeOrders.totalItems,
        activeOrdersPlacedLast24h: result.activeOrdersLast24h.totalItems,
        awaitingShipmentCount: result.awaitingShipment.totalItems,
        overdueCount: result.overdue.totalItems,
        recentOrders: result.recentOrdersList.items,
    };
}

async function fetchClientsSection(): Promise<Partial<DashboardData>> {
    const result = await adminApi(DashboardClientsDocument);
    return {
        myClientsCount: result.counterpartySummary.totalCount,
        unassignedClientsCount: result.unassignedCounterpartyCount,
    };
}

// The same filter as the list's "no responsible manager" view, so the tile equals its total.
export const UNASSIGNED_PARTNERS_OPTIONS = { take: 0, filter: { responsibleId: { in: [''] } } };

async function fetchPartnersSection(): Promise<Partial<DashboardData>> {
    const result = await adminApi(DashboardPartnersDocument, {
        unassigned: UNASSIGNED_PARTNERS_OPTIONS,
    });
    return {
        myClientsCount: result.visiblePartners.totalItems,
        unassignedClientsCount: result.unassignedPartners.totalItems,
    };
}

const timeOf = (task: WorkTask): number =>
    task.createdAt ? new Date(task.createdAt).getTime() : 0;

async function fetchApprovalsSection(): Promise<Partial<DashboardData>> {
    const { myWorkTasks } = await adminApi(DashboardWorkTasksDocument);
    if (!myWorkTasks.available) return { workApprovalsAvailable: false };
    return {
        workApprovalsAvailable: true,
        pendingApprovalsCount: myWorkTasks.items.length,
        pendingApprovalsMore: myWorkTasks.nextCursor !== null,
        recentApprovals: [...myWorkTasks.items].sort((a, b) => timeOf(b) - timeOf(a)),
    };
}

type SectionFetchers = Record<DashboardSection, () => Promise<Partial<DashboardData>>>;

const sectionFetchers = (partners: boolean, noReserveCodes: string[]): SectionFetchers => ({
    orders: () => fetchOrdersSection(noReserveCodes),
    clients: partners ? fetchPartnersSection : fetchClientsSection,
    approvals: fetchApprovalsSection,
});

function emptyDashboardData(): DashboardData {
    return {
        activeOrdersCount: 0,
        activeOrdersPlacedLast24h: 0,
        awaitingShipmentCount: 0,
        overdueCount: 0,
        myClientsCount: 0,
        unassignedClientsCount: 0,
        recentOrders: [],
        workApprovalsAvailable: false,
        pendingApprovalsCount: 0,
        pendingApprovalsMore: false,
        recentApprovals: [],
    };
}

// One query per section so a single failing query (permission, resolver error) blanks only its own tiles.
export async function fetchDashboardData(
    partners = false,
    noReserveCodes: string[] = [],
): Promise<DashboardLoadResult> {
    const fetchers = sectionFetchers(partners, noReserveCodes);
    const sections = Object.keys(fetchers) as DashboardSection[];
    const settled = await Promise.allSettled(sections.map(section => fetchers[section]()));
    const data = emptyDashboardData();
    const failed: DashboardLoadResult['failed'] = {};
    settled.forEach((outcome, index) => {
        if (outcome.status === 'fulfilled') Object.assign(data, outcome.value);
        else {
            const reason: unknown = outcome.reason;
            failed[sections[index]] = reason instanceof Error ? reason.message : String(reason);
            console.warn(`[dashboard] section "${sections[index]}" failed:`, reason);
        }
    });
    return { data, failed };
}
