import { describe, expect, it } from 'vitest';

import { lastMonthsWindow, openRows, suggestedAmount } from '../../range-suggestion';

describe('range suggestion', () => {
    it('takes the amount less the moved share of the partner fact', () => {
        expect(suggestedAmount(1000, 250, 750)).toBe(750);
        expect(suggestedAmount(1000, 1000, 0)).toBe(0);
    });

    it('gives no suggestion without a moved fact or a base', () => {
        expect(suggestedAmount(1000, 0, 500)).toBeNull();
        expect(suggestedAmount(1000, 0, 0)).toBeNull();
        expect(suggestedAmount(1000, 100, -200)).toBeNull();
    });

    it('counts the last three months up to yesterday, clamping a short month', () => {
        expect(lastMonthsWindow('2026-12-03', 3)).toEqual({ from: '2026-09-03', to: '2026-12-02' });
        expect(lastMonthsWindow('2026-05-31', 3)).toEqual({ from: '2026-02-28', to: '2026-05-30' });
        expect(lastMonthsWindow('2026-01-01', 3)).toEqual({ from: '2025-10-01', to: '2025-12-31' });
    });

    it('turns moved pairs into open-ended ranges', () => {
        const units = new Map([['c', ['p1|c', 'p2|c']]]);
        expect(openRows([{ customerErpId: 'c', productErpId: 'p' }], units)).toEqual([
            { unit: 'p1|c', productErpId: 'p', validFrom: '1900-01-01', validTo: null },
            { unit: 'p2|c', productErpId: 'p', validFrom: '1900-01-01', validTo: null },
        ]);
        expect(openRows([{ customerErpId: 'other', productErpId: 'p' }], units)).toEqual([]);
    });
});
