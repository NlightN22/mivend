import { describe, expect, it } from 'vitest';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { toApprovalInboundErrorRow } from '../../health/approval-inbound-error.provider';

describe('toApprovalInboundErrorRow', () => {
    const receivedAt = new Date('2026-12-01T10:00:00Z');
    const result = new ExternalApprovalResult({
        id: 5,
        eventId: 'evt-1',
        approvalId: 'appr-1',
        eventType: 'approval.completed',
        outcome: 'rejected',
        status: 'rejected',
        reason: 'unknown kind',
        rawPayload: '{"a":1}',
        receivedAt,
    });

    it('maps a rejected result with a stored payload to a replayable row without a dismiss action', () => {
        expect(toApprovalInboundErrorRow(result)).toEqual({
            id: 'approvals:5',
            source: 'approvals',
            stream: 'approval.completed',
            entityId: 'appr-1',
            status: 'rejected',
            attempts: 1,
            firstFailedAt: receivedAt,
            lastError: 'unknown kind',
            updatedAt: receivedAt,
            outcome: 'rejected',
            outcomeReason: null,
            replayable: true,
            dismissable: false,
        });
    });

    it('is not replayable without a stored payload or when the result is not rejected', () => {
        expect(
            toApprovalInboundErrorRow(new ExternalApprovalResult({ ...result, rawPayload: null }))
                .replayable,
        ).toBe(false);
        expect(
            toApprovalInboundErrorRow(new ExternalApprovalResult({ ...result, status: 'stale' }))
                .replayable,
        ).toBe(false);
    });
});
