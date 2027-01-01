import { describe, expect, it } from 'vitest';

import {
    REBATE_SKIP_TEXT,
    rebateSkipCode,
    type RebateSkipCode,
} from '../../rebate-settlement-skip-codes';

describe('rebateSkipCode', () => {
    it('maps every produced text back to its code', () => {
        for (const code of Object.keys(REBATE_SKIP_TEXT) as RebateSkipCode[]) {
            const text = REBATE_SKIP_TEXT[code];
            const produced =
                typeof text === 'string' ? text : text('11111111-1111-4111-8111-111111111111');
            expect(rebateSkipCode(produced)).toBe(code);
        }
    });

    it('returns null for an unknown text', () => {
        expect(rebateSkipCode('something else')).toBeNull();
    });
});
