import { describe, expect, it } from 'vitest';
import {
    blankPolicyForm,
    inputOfForm,
    moveStep,
    policyIssues,
} from '../../utils/commercialPolicyForm';

const target = { uuid: null, expectedRevision: null };

describe('commercial policy form', () => {
    it('sends money in minor units and no scope ids behind an "all" choice', () => {
        const form = {
            ...blankPolicyForm(),
            type: 'total-budget',
            amount: '1 500,5',
            customerIds: ['left-over'],
        };

        const input = inputOfForm('limit', form, target);

        expect(input.rules).toMatchObject({ type: 'total-budget', amount: 150050 });
        expect(input.scope.customerIds).toEqual([]);
    });

    it('sends an unreadable number as missing and no exhaustion behaviour for a rate cap', () => {
        const input = inputOfForm('limit', { ...blankPolicyForm(), percent: 'ten' }, target);

        expect(input.rules.percent).toBeNull();
        expect(input.rules.onExhaustion).toBeNull();
    });

    it('reads the refused fields out of the server message', () => {
        expect(policyIssues('COMMERCIAL_POLICY_INVALID validTo:date,customers:choose')).toEqual({
            code: 'INVALID',
            issues: [
                { field: 'validTo', code: 'date' },
                { field: 'customers', code: 'choose' },
            ],
        });
        expect(policyIssues('COMMERCIAL_POLICY_STALE')?.code).toBe('STALE');
        expect(policyIssues('Network error')).toBeNull();
    });

    it('moves a step by one place and keeps the ends', () => {
        expect(moveStep(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
        expect(moveStep(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    });

    it('sends an empty stacking cap as none and an unreadable one as refused', () => {
        const capOf = (capPercent: string): number | null | undefined =>
            inputOfForm(
                'compatibility',
                { ...blankPolicyForm(), mode: 'stacking', capPercent },
                target,
            ).rules.capPercent;

        expect(capOf('')).toBeNull();
        expect(capOf('12,5')).toBe(12.5);
        expect(capOf('ten')).toBe(-1);
    });
});
