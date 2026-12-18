import type { StatusBadgeVariant } from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    toVendureFilter,
    type FilterColumn,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import {
    ExternalApprovalsDocument,
    WaitingApprovalsCountDocument,
    type ExternalApprovalListOptions,
    type ExternalApprovalsQuery,
} from './generated/graphql';

export type ExternalApprovalItem = ExternalApprovalsQuery['externalApprovals']['items'][number];

export interface ExternalApprovalsFilters {
    search: string;
    view: string;
    conditions: FilterCondition[];
}

export const BLANK_EXTERNAL_FILTERS: ExternalApprovalsFilters = {
    search: '',
    view: 'all',
    conditions: [],
};

export const EXTERNAL_STATES = [
    'queued',
    'waiting',
    'approved',
    'rejected',
    'returned',
    'cancelled',
    'failed',
    'not-required',
] as const;
export const EXTERNAL_TYPES = ['order', 'plan', 'plan-cancel', 'slice-set', 'reservation'] as const;

export const EXTERNAL_VIEWS = [
    { key: 'all', state: '' },
    { key: 'waiting', state: 'waiting' },
    { key: 'approved', state: 'approved' },
    { key: 'rejected', state: 'rejected' },
    { key: 'returned', state: 'returned' },
    { key: 'failed', state: 'failed' },
] as const;

export const EXTERNAL_SORT_FIELDS = ['createdAt', 'documentNumber', 'subject', 'state', 'type'];

export const EXTERNAL_STATE_VARIANT: Record<string, StatusBadgeVariant> = {
    queued: 'neutral',
    waiting: 'warning',
    approved: 'success',
    rejected: 'danger',
    returned: 'warning',
    cancelled: 'neutral',
    failed: 'danger',
    'not-required': 'neutral',
};

export const externalStateLabelKey = (state: string): string =>
    `externalApprovals.list.state.${(EXTERNAL_STATES as readonly string[]).includes(state) ? state : 'unknown'}`;

export const externalTypeLabelKey = (type: string): string =>
    `externalApprovals.list.type.${(EXTERNAL_TYPES as readonly string[]).includes(type) ? type : 'unknown'}`;

// The document the request belongs to: an order opens by its code, a plan by its id.
export function externalDocumentPath(
    item: Pick<ExternalApprovalItem, 'type' | 'documentId' | 'documentNumber'>,
): string | null {
    if ((item.type === 'order' || item.type === 'reservation') && item.documentNumber)
        return `/orders/${item.documentNumber}`;
    if ((item.type === 'plan' || item.type === 'plan-cancel') && item.documentId)
        return `/sales-plans/${item.documentId}`;
    if (item.type === 'slice-set' && item.documentId)
        return `/planning/slice-sets/${encodeURIComponent(item.documentId)}`;
    return null;
}

export function toExternalFilter(
    filters: ExternalApprovalsFilters,
    columns: FilterColumn[],
): Record<string, unknown> {
    const filter = toVendureFilter(filters.conditions, columns);
    const and: Record<string, unknown>[] = [];
    const view = EXTERNAL_VIEWS.find(v => v.key === filters.view);
    if (view?.state) and.push({ state: { eq: view.state } });
    const search = filters.search.trim();
    if (search) and.push({ documentNumber: { contains: search } });
    if (and.length) filter._and = [...((filter._and as unknown[]) ?? []), ...and];
    return filter;
}

export function externalConditionsToUrl(conditions: FilterCondition[]): string {
    return conditionsToQuery(conditions);
}

export function externalConditionsFromUrl(
    value: string,
    columns: FilterColumn[],
): FilterCondition[] {
    return conditionsFromQuery(value, columns);
}

export async function fetchExternalApprovals(
    options: ExternalApprovalListOptions,
): Promise<{ items: ExternalApprovalItem[]; totalItems: number }> {
    return (await adminApi(ExternalApprovalsDocument, { options })).externalApprovals;
}

const PENDING_STATES = ['failed', 'returned', 'waiting', 'queued'];

// The newest request of each kind of one order, pending ones first.
export function latestOrderRequests(items: ExternalApprovalItem[]): ExternalApprovalItem[] {
    const latest = new Map<string, ExternalApprovalItem>();
    for (const item of items) {
        const key = `${item.type}:${item.approvalType ?? ''}`;
        const seen = latest.get(key);
        if (!seen || item.createdAt > seen.createdAt) latest.set(key, item);
    }
    const rank = (item: ExternalApprovalItem): number =>
        PENDING_STATES.includes(item.state) ? 0 : 1;
    return [...latest.values()].sort((a, b) => rank(a) - rank(b));
}

// Empty when there is none or the caller cannot read the list.
export async function fetchOrderApprovalItems(orderId: string): Promise<ExternalApprovalItem[]> {
    try {
        const page = await fetchExternalApprovals({
            take: 20,
            filter: { documentId: { eq: orderId }, type: { in: ['order', 'reservation'] } },
            sort: { createdAt: 'DESC' },
        });
        return latestOrderRequests(page.items);
    } catch {
        return [];
    }
}

export async function fetchWaitingApprovalsCount(): Promise<number> {
    return (await adminApi(WaitingApprovalsCountDocument)).externalApprovals.totalItems;
}
