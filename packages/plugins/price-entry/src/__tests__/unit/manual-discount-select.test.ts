import { describe, expect, it } from 'vitest';

import { selectManualDiscounts } from '../../manual-discount-select';
import type { LineDiscount } from '../../line-discount.service';

const d = (over: Partial<LineDiscount> & { lineId: string }): LineDiscount => ({
    productErpId: 'p',
    reference: 100,
    limitReference: 100,
    effective: 80,
    percent: 20,
    manual: true,
    ...over,
});

describe('selectManualDiscounts', () => {
    it('keeps only judged manual lines with a real discount and attaches the setter', () => {
        const result = selectManualDiscounts(
            [
                d({ lineId: '1' }),
                d({ lineId: '2', manual: false }),
                d({ lineId: '3' }),
                d({ lineId: '4', effective: 120, percent: -20 }),
                d({ lineId: '5', effective: 100, percent: 0 }),
                d({ lineId: '6', reference: 0, limitReference: 0, effective: 0, percent: null }),
            ],
            new Set(['1', '2', '4', '5', '6']),
            new Map([['1', 'staff-1']]),
        );
        expect(result).toEqual([
            {
                lineId: '1',
                productErpId: 'p',
                reference: 100,
                effective: 80,
                setterErpId: 'staff-1',
            },
        ]);
    });
});
