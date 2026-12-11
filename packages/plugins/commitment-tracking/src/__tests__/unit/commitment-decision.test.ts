import { describe, expect, it } from 'vitest';

import { CommitmentDecisionError, checkDecision } from '../../commitment-decision';

describe('commitment decision check', () => {
    it('accepts the three resolutions and trims the reason', () => {
        expect(checkDecision('limits-zeroed', '  ')).toEqual({
            resolution: 'limits-zeroed',
            reason: null,
        });
        expect(checkDecision('terminated', ' ok ')).toEqual({
            resolution: 'terminated',
            reason: 'ok',
        });
        expect(checkDecision('kept', 'why')).toEqual({ resolution: 'kept', reason: 'why' });
    });

    it('refuses kept without a reason, an unknown resolution and a huge reason', () => {
        expect(() => checkDecision('kept', '   ')).toThrow(CommitmentDecisionError);
        expect(() => checkDecision('cancel', null)).toThrow(CommitmentDecisionError);
        expect(() => checkDecision('terminated', 'x'.repeat(2001))).toThrow(
            CommitmentDecisionError,
        );
    });
});
