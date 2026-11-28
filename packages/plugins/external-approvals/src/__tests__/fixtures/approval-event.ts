import type { ApprovalEvent } from '../../approval-event';

export const APPROVAL_ID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
export const ORDER_UUID = '11111111-2222-4333-8444-555555555555';
export const IDEMPOTENCY_KEY = '99999999-2222-4333-8444-555555555555';

export function approvalEvent(
    over: Partial<Omit<ApprovalEvent, 'payload'>> & {
        payload?: Partial<ApprovalEvent['payload']>;
    } = {},
): ApprovalEvent {
    const { payload, ...rest } = over;
    return {
        eventId: crypto.randomUUID(),
        eventType: 'approval.completed',
        schemaVersion: 1,
        occurredAt: '2026-01-01T10:00:00Z',
        correlationId: 'corr-1',
        causationId: IDEMPOTENCY_KEY,
        entityId: ORDER_UUID,
        entityVersion: 1,
        payload: {
            approvalId: APPROVAL_ID,
            requestId: 'req-1',
            outcome: 'approved',
            decisions: [
                { step: 's1', userId: 'u1', action: 'approve', decidedAt: '2026-01-01T10:00:00Z' },
            ],
            ...payload,
        },
        ...rest,
    };
}
