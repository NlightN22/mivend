import { describe, expect, it, vi } from 'vitest';

import { isIgnoredWorkEvent } from '../../approval-event';
import { ApprovalResultService } from '../../approval-result.service';

describe('Work notices that mivend ignores', () => {
    it.each(['approval.reassigned', 'action-task.reassigned'])(
        'drops %s without touching any request or storing a result row',
        async eventType => {
            const touched = vi.fn();
            const service = new ApprovalResultService(
                ...(Array(11).fill(new Proxy({}, { get: () => touched })) as ConstructorParameters<
                    typeof ApprovalResultService
                >),
            );
            const value = JSON.stringify({ eventType, payload: { approvalId: 'a' } });
            await expect(
                service.handle({ value, key: 'a', partition: 0, offset: '1' }),
            ).resolves.toBe('foreign');
            expect(touched).not.toHaveBeenCalled();
        },
    );

    it('keeps results and unreadable messages on the normal path', () => {
        expect(isIgnoredWorkEvent(JSON.stringify({ eventType: 'approval.completed' }))).toBe(false);
        expect(isIgnoredWorkEvent('not json')).toBe(false);
        expect(isIgnoredWorkEvent(null)).toBe(false);
    });
});
