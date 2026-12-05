export const APPROVAL_EVENT_TYPES = [
    'approval.completed',
    'approval.returned',
    'approval.cancelled',
] as const;
// Work's notices that an open task changed hands: nothing here follows the assignee.
const IGNORED_EVENT_TYPES = ['approval.reassigned', 'action-task.reassigned'] as const;

export const APPROVAL_OUTCOMES = ['approved', 'rejected', 'returned', 'cancelled'] as const;
const DECISION_ACTIONS = ['approve', 'reject', 'return'] as const;

export type ApprovalEventType = (typeof APPROVAL_EVENT_TYPES)[number];
export type ApprovalResultOutcome = (typeof APPROVAL_OUTCOMES)[number];

export interface ApprovalDecision {
    step: string;
    userId: string;
    action: (typeof DECISION_ACTIONS)[number];
    comment?: string;
    decidedAt: string;
}

export interface ApprovalEvent {
    eventId: string;
    eventType: ApprovalEventType;
    schemaVersion: 1;
    occurredAt: string;
    correlationId: string;
    causationId?: string;
    entityId: string;
    entityVersion: number;
    payload: {
        approvalId: string;
        requestId: string;
        outcome: ApprovalResultOutcome;
        decisions: ApprovalDecision[];
        reason?: string;
        auto?: boolean;
    };
}

export type ParsedApprovalMessage =
    | { ok: true; event: ApprovalEvent }
    | { ok: false; reason: string; eventId?: string; approvalId?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
    return typeof value === 'string' && (values as readonly string[]).includes(value);
}

function isDateTime(value: unknown): boolean {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function str(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
}

function decisionProblem(decision: unknown): string | null {
    if (!isRecord(decision)) return 'decision is not an object';
    if (!str(decision.step)) return 'decision.step';
    if (!str(decision.userId)) return 'decision.userId';
    if (!isOneOf(DECISION_ACTIONS, decision.action)) return 'decision.action';
    if (!isDateTime(decision.decidedAt)) return 'decision.decidedAt';
    if (decision.comment !== undefined && typeof decision.comment !== 'string')
        return 'decision.comment';
    return null;
}

// Structure only: the producer value is an internal name and is deliberately not checked.
function envelopeProblem(raw: Record<string, unknown>): string | null {
    if (typeof raw.eventId !== 'string' || !UUID.test(raw.eventId)) return 'eventId';
    if (!isOneOf(APPROVAL_EVENT_TYPES, raw.eventType)) return 'eventType';
    if (raw.schemaVersion !== 1) return 'schemaVersion';
    if (!isDateTime(raw.occurredAt)) return 'occurredAt';
    if (typeof raw.correlationId !== 'string') return 'correlationId';
    if (raw.causationId !== undefined && typeof raw.causationId !== 'string') return 'causationId';
    if (!str(raw.entityId)) return 'entityId';
    if (!Number.isInteger(raw.entityVersion)) return 'entityVersion';
    return null;
}

function payloadProblem(payload: unknown): string | null {
    if (!isRecord(payload)) return 'payload';
    if (!str(payload.approvalId)) return 'payload.approvalId';
    if (!str(payload.requestId)) return 'payload.requestId';
    if (!isOneOf(APPROVAL_OUTCOMES, payload.outcome)) return 'payload.outcome';
    if (payload.decisions === undefined && payload.outcome === 'cancelled') payload.decisions = [];
    if (!Array.isArray(payload.decisions)) return 'payload.decisions';
    for (const decision of payload.decisions) {
        const problem = decisionProblem(decision);
        if (problem) return `payload.${problem}`;
    }
    return null;
}

export function parseApprovalMessage(text: string | null | undefined): ParsedApprovalMessage {
    if (!text) return { ok: false, reason: 'empty message' };
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return { ok: false, reason: 'not valid JSON' };
    }
    if (!isRecord(raw)) return { ok: false, reason: 'not a JSON object' };
    const eventId = typeof raw.eventId === 'string' ? raw.eventId : undefined;
    const approvalId =
        isRecord(raw.payload) && typeof raw.payload.approvalId === 'string'
            ? raw.payload.approvalId
            : undefined;
    const problem = envelopeProblem(raw) ?? payloadProblem(raw.payload);
    if (problem) return { ok: false, reason: `invalid field: ${problem}`, eventId, approvalId };
    return { ok: true, event: raw as unknown as ApprovalEvent };
}

export function isIgnoredWorkEvent(text: string | null | undefined): boolean {
    if (!text) return false;
    try {
        const raw: unknown = JSON.parse(text);
        return isRecord(raw) && isOneOf(IGNORED_EVENT_TYPES, raw.eventType);
    } catch {
        return false;
    }
}
