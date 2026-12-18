import { describe, expect, it } from 'vitest';
import { applyApprovalHolds } from '../../utils/approvalHolds';
import { describeConsequence } from '../../utils/findingConsequence';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';

const finding = { id: '1', checkCode: 'order.below-floor-price' } as OrderCheckFinding;
const warn = new Map([['1', describeConsequence('warn')]]);
const request = (state: string) => [{ approvalType: 'price.below-floor', state }];

describe('approval holds on line findings', () => {
    it('marks the finding as blocking while its approval holds the order', () => {
        for (const state of ['waiting', 'queued', 'rejected', 'failed']) {
            const held = applyApprovalHolds(warn, [finding], request(state));
            expect(held.get('1')).toMatchObject({ consequence: 'block', variant: 'danger' });
            expect(held.get('1')?.label).toBe('Blocks sending to the ERP until approved');
        }
    });

    it('keeps the warning once nothing is held', () => {
        for (const requests of [request('approved'), request('cancelled'), []])
            expect(applyApprovalHolds(warn, [finding], requests).get('1')?.consequence).toBe(
                'warn',
            );
    });
});
