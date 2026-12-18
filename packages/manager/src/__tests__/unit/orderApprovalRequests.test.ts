import { describe, expect, it } from 'vitest';
import { latestOrderRequests, type ExternalApprovalItem } from '../../api/externalApprovalList';
import { requestKindKey } from '../../utils/approvalRequestKind';
import en from '../../i18n/en/externalApprovals';
import ru from '../../i18n/ru/externalApprovals';

const item = (id: string, approvalType: string, state: string, createdAt: string) =>
    ({ id, type: 'order', approvalType, state, createdAt }) as unknown as ExternalApprovalItem;

describe('approval requests of one order', () => {
    it('keeps the newest of each kind and puts the pending one first', () => {
        const list = latestOrderRequests([
            item('a', 'credit.limit-exceeded', 'approved', '2026-01-03'),
            item('b', 'price.below-floor', 'waiting', '2026-01-02'),
            item('c', 'price.below-floor', 'rejected', '2026-01-01'),
        ]);
        expect(list.map(i => i.id)).toEqual(['b', 'a']);
    });

    it('names every kind in both languages', () => {
        for (const approvalType of ['price.below-floor', 'credit.limit-exceeded', 'new.kind']) {
            const name = requestKindKey({ type: 'order', approvalType }).split('.').pop() as string;
            for (const messages of [en, ru])
                expect(messages.order.requestKind).toHaveProperty(name);
        }
    });
});
