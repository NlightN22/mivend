import { approvalCardUrl } from '../list/approval-card-url';

export interface WorkTaskItem {
    approvalId: string;
    taskId: string;
    step: string | null;
    title: string;
    approvalType: string;
    source: string;
    documentId: string | null;
    documentNumber: string | null;
    counterparty: string | null;
    initiatorId: string | null;
    initiatorName: string | null;
    createdAt: string | null;
    dueDate: string | null;
    overdue: boolean;
    waitingFor: string | null;
    number: string | null;
    outcome: string | null;
    finishedAt: string | null;
    cardUrl: string | null;
}

export interface WorkTaskPage {
    available: boolean;
    items: WorkTaskItem[];
    nextCursor: string | null;
}

export const EMPTY_PAGE: WorkTaskPage = { available: true, items: [], nextCursor: null };
export const UNAVAILABLE_PAGE: WorkTaskPage = { available: false, items: [], nextCursor: null };

const text = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;

function mapItem(raw: Record<string, unknown>, baseUrl: string | undefined): WorkTaskItem {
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
        initiatorId: text(raw.initiatorId),
        initiatorName: text(raw.initiatorName),
        createdAt: text(raw.createdAt),
        dueDate: text(raw.dueDate),
        overdue: raw.overdue === true,
        waitingFor: text(raw.waitingFor),
        number: text(raw.number),
        outcome: text(raw.outcome),
        finishedAt: text(raw.finishedAt),
        cardUrl: approvalCardUrl(baseUrl, approvalId),
    };
}

export function mapTasksBody(body: unknown, baseUrl: string | undefined): WorkTaskPage {
    const record = (body ?? {}) as { items?: unknown; nextCursor?: unknown };
    const items = Array.isArray(record.items) ? (record.items as Record<string, unknown>[]) : [];
    return {
        available: true,
        items: items
            .filter(raw => raw !== null && typeof raw === 'object')
            .map(raw => mapItem(raw, baseUrl)),
        nextCursor: text(record.nextCursor),
    };
}
