import { describe, expect, it } from 'vitest';

import { brandNames } from '../../manager-card/manager-performance-rules';
import type { FrozenKpi, FrozenSet } from '../../types';

const kpi = (setCodes: string[]): FrozenKpi => ({
    name: 'k',
    unit: 'money',
    additive: true,
    factSource: 'turnover',
    definitionVersion: 1,
    filters: setCodes.map(setCode => ({ setCode })),
});
const sets: Record<string, FrozenSet> = {
    b1: { dimension: 'brand', name: 'Brand A', runs: [] },
    g1: { dimension: 'productGroup', name: 'Group', runs: [] },
};

describe('brand names of a KPI', () => {
    it('lists only brand sets and is empty for a plain KPI', () => {
        expect(brandNames(kpi(['b1', 'g1']), sets)).toEqual(['Brand A']);
        expect(brandNames(kpi([]), sets)).toEqual([]);
        expect(brandNames(undefined, sets)).toEqual([]);
        expect(brandNames(kpi(['missing']), sets)).toEqual([]);
    });
});
