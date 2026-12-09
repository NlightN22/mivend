import { adminApi } from './client';
import { WorkAccessDocument } from './generated/graphql';

export interface WorkTask {
    approvalId: string;
    taskId: string;
    step: string | null;
    title: string;
    approvalType: string;
    source: string;
    documentId: string | null;
    documentNumber: string | null;
    counterparty: string | null;
    counterpartyUrl: string | null;
    initiatorId: string | null;
    initiatorName: string | null;
    createdAt: string;
    dueDate: string | null;
    overdue: boolean;
    waitingFor: string | null;
    number: string | null;
    outcome: string | null;
    finishedAt: string | null;
    cardUrl: string | null;
}

export interface WorkTasksPage {
    items: WorkTask[];
    nextCursor: string | null;
}

export interface WorkSession {
    accessToken: string;
    apiBaseUrl: string;
    source: string;
    hubBaseUrl: string | null;
}

export interface WorkTasksQuery {
    scope: 'mine' | 'initiated';
    state: 'open' | 'completed';
    q?: string;
    cursor?: string | null;
    size?: number;
}

export const WORK_PAGE_SIZE = 100;

const text = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;

export function workCardUrl(hubBaseUrl: string | null, approvalId: string): string | null {
    if (!hubBaseUrl || !approvalId) return null;
    try {
        return new URL(`/approvals/${encodeURIComponent(approvalId)}`, hubBaseUrl).toString();
    } catch {
        return null;
    }
}

export function mapWorkTask(raw: Record<string, unknown>, hubBaseUrl: string | null): WorkTask {
    const approvalId = text(raw.approvalId) ?? '';
    return {
        approvalId,
        taskId: text(raw.taskId) ?? approvalId,
        step: text(raw.step),
        title: text(raw.title) ?? '',
        approvalType: text(raw.approvalType) ?? '',
        source: text(raw.source) ?? '',
        documentId: text(raw.documentId),
        documentNumber: text(raw.documentNumber),
        counterparty: text(raw.counterparty),
        counterpartyUrl: text(raw.counterpartyUrl),
        initiatorId: text(raw.initiatorId),
        initiatorName: text(raw.initiatorName),
        createdAt: text(raw.createdAt) ?? '',
        dueDate: text(raw.dueDate),
        overdue: raw.overdue === true,
        waitingFor: text(raw.waitingFor),
        number: text(raw.number),
        outcome: text(raw.outcome),
        finishedAt: text(raw.finishedAt),
        cardUrl: workCardUrl(hubBaseUrl, approvalId),
    };
}

// Null for a session without a provider token (local password) or with the feature off: the block is simply absent.
export async function fetchWorkSession(): Promise<WorkSession | null> {
    const { workAccess } = await adminApi(WorkAccessDocument);
    if (!workAccess) return null;
    const { accessToken, apiBaseUrl, source, hubBaseUrl } = workAccess;
    return { accessToken, apiBaseUrl, source, hubBaseUrl };
}

export function workTasksUrl(session: WorkSession, query: WorkTasksQuery): string {
    const url = new URL('/api/v1/tasks', session.apiBaseUrl);
    url.searchParams.set('scope', query.scope);
    url.searchParams.set('state', query.state);
    url.searchParams.set('type', 'approval');
    url.searchParams.set('source', session.source);
    url.searchParams.set('size', String(Math.min(query.size ?? WORK_PAGE_SIZE, WORK_PAGE_SIZE)));
    if (query.q) url.searchParams.set('q', query.q);
    if (query.cursor) url.searchParams.set('cursor', query.cursor);
    return url.toString();
}

export async function fetchWorkTasks(
    session: WorkSession,
    query: WorkTasksQuery,
): Promise<WorkTasksPage> {
    const response = await fetch(workTasksUrl(session, query), {
        headers: { authorization: `Bearer ${session.accessToken}`, accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Work service answered ${response.status}`);
    const body = (await response.json()) as { items?: unknown; nextCursor?: unknown };
    const items = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
    return {
        items: items.map(item => mapWorkTask(item, session.hubBaseUrl)),
        nextCursor: text(body.nextCursor),
    };
}

const KIND_LABEL_KEYS: Record<string, string> = {
    'credit.limit-exceeded': 'creditLimitExceeded',
    'credit.term-extension': 'creditTermExtension',
    'price.below-floor': 'priceBelowFloor',
    'discount.above-limit': 'discountAboveLimit',
    'discount.grant': 'discountGrant',
    'reservation.extension': 'reservationExtension',
    'sales-plan.approval': 'salesPlanApproval',
    'sales-plan.cancellation': 'salesPlanCancellation',
    'slice-set.approval': 'sliceSetApproval',
    'territory.transfer': 'territoryTransfer',
    'territory.product-transfer': 'territoryProductTransfer',
};

export function workKindLabelKey(kind: string): string | null {
    return Object.prototype.hasOwnProperty.call(KIND_LABEL_KEYS, kind)
        ? `dashboardParts.approvalKind.${KIND_LABEL_KEYS[kind]}`
        : null;
}

// The translated kind label (the kind code as it is when unknown), then the document number, then the counterparty.
export function describeWorkTask(
    task: Pick<WorkTask, 'approvalType' | 'title' | 'documentNumber' | 'counterparty'>,
    translate: (key: string) => string,
): string {
    const key = workKindLabelKey(task.approvalType);
    const label = key ? translate(key) : task.approvalType || task.title;
    return [label, task.documentNumber, task.counterparty].filter(Boolean).join(' · ');
}
