import { describe, expect, it } from 'vitest';

import { splitByWeights } from '../../allocation-rules';
import { additiveKpis, hierarchySummableKpis } from '../../plan-kpi-lines';
import type { PlanSnapshot } from '../../types';

const snapshot = {
    kpis: {
        turnover: { unit: 'money', additive: true },
        kilograms: { unit: 'weight_kg', additive: true },
        base: { unit: 'count', additive: false },
        ratio: { unit: 'money', additive: false },
    },
} as unknown as PlanSnapshot;

describe('KPIs summed up the hierarchy', () => {
    it('adds counts of active partners to the additive KPIs and never a ratio', () => {
        expect([...hierarchySummableKpis(snapshot)].sort()).toEqual([
            'base',
            'kilograms',
            'turnover',
        ]);
        expect(additiveKpis(snapshot).has('base')).toBe(false);
        expect(hierarchySummableKpis(null).size).toBe(0);
    });

    it('splits grams and counts in integers without losing a unit', () => {
        const even = [
            { key: 'a', weight: 1 },
            { key: 'b', weight: 1 },
            { key: 'c', weight: 1 },
        ];
        for (const total of [7, 40, 5_000_001]) {
            const parts = [...splitByWeights(total, even).values()];
            expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
            expect(parts.every(Number.isInteger)).toBe(true);
        }
    });
});
