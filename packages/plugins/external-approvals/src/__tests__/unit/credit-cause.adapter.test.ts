import { describe, expect, it } from 'vitest';

import { creditVerdict } from '../../cause/credit-cause.adapter';

const base = {
    exceeded: false,
    overdue: false,
    limitControlled: true,
} as NonNullable<Parameters<typeof creditVerdict>[0]>;

describe('creditVerdict', () => {
    it('keeps the request while the limit is exceeded, also after a partial payment', () => {
        expect(creditVerdict({ ...base, exceeded: true })).toEqual({
            remains: true,
            causes: ['limit-exceeded'],
        });
    });

    it('names every cause that remains', () => {
        expect(creditVerdict({ ...base, exceeded: true, overdue: true })).toEqual({
            remains: true,
            causes: ['limit-exceeded', 'overdue'],
        });
    });

    it('closes only when nothing is exceeded and nothing is overdue', () => {
        expect(creditVerdict(base)).toEqual({ remains: false });
    });

    it('fails closed when the order cannot be judged or the buyer is not limit-controlled', () => {
        expect(creditVerdict(null).remains).toBe(true);
        expect(creditVerdict({ ...base, limitControlled: false }).remains).toBe(true);
    });
});
