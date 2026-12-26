import { describe, expect, it } from 'vitest';

import { distribution, summarizePlan } from '../../initial-limits/initial-limits-summary';
import type { PlannedPartner } from '../../initial-limits/initial-limits-plan.service';

const cp = (apply: 'auto' | 'manual' | 'no-history' | 'no-contract', rub: number, term: number) =>
    ({
        apply,
        proposal: { amountMinor: BigInt(rub * 100), termDays: term },
    }) as unknown as PlannedPartner['counterparties'][number];

describe('plan summary', () => {
    it('gives min, average, median, p90, max and total', () => {
        expect(distribution([])).toBeNull();
        expect(distribution([1000, 2000, 3000, 4000, 10000])).toEqual({
            count: 5,
            min: 1000,
            avg: 4000,
            median: 3000,
            p90: 10000,
            max: 10000,
            total: 20000,
        });
        expect(distribution([1, 2, 3, 4])?.median).toBe(2.5);
    });

    it('counts every category and measures only what would be applied', () => {
        const plan = [
            { counterparties: [cp('auto', 3000, 3), cp('manual', 900000, 5)] },
            {
                counterparties: [
                    cp('auto', 5000, 5),
                    cp('no-history', 0, 3),
                    cp('no-contract', 0, 3),
                ],
            },
        ] as unknown as PlannedPartner[];
        const summary = summarizePlan(plan);
        expect(summary.partners).toBe(2);
        expect(summary.counterparties).toEqual({
            auto: 2,
            manual: 1,
            'no-history': 1,
            'no-contract': 1,
        });
        expect(summary.amountRub).toMatchObject({ count: 2, min: 3000, max: 5000, total: 8000 });
        expect(summary.termDays).toMatchObject({ min: 3, max: 5 });
    });
});
