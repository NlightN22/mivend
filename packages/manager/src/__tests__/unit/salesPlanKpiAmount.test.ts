import { describe, expect, it } from 'vitest';
import { isSummableKpi, kpiUnitSuffix, parseKpiAmount } from '../../utils/salesPlanKpiAmount';

const labels = { currency: '$', kg: 'kg', partners: 'partners', points: 'points' };

describe('KPI amounts by unit', () => {
    it('converts typed values to minor units, grams and whole counts', () => {
        expect(parseKpiAmount({ unit: 'money' }, '10,50')).toBe(1050);
        expect(parseKpiAmount({ unit: 'weight_kg' }, '0,5')).toBe(500);
        expect(parseKpiAmount({ unit: 'weight_kg' }, '12.5')).toBe(12500);
        expect(parseKpiAmount({ unit: 'count' }, '1 200')).toBe(1200);
    });

    it('refuses what the unit cannot hold', () => {
        expect(parseKpiAmount({ unit: 'count' }, '1,5')).toBeNull();
        expect(parseKpiAmount({ unit: 'weight_kg' }, '1,2345')).toBeNull();
        expect(parseKpiAmount({ unit: 'money' }, '1,005')).toBeNull();
    });

    it('sums additive KPIs and counts, never a ratio', () => {
        expect(isSummableKpi({ unit: 'money', additive: true })).toBe(true);
        expect(isSummableKpi({ unit: 'weight_kg', additive: true })).toBe(true);
        expect(isSummableKpi({ unit: 'count', additive: false })).toBe(true);
        expect(isSummableKpi({ unit: 'money', additive: false })).toBe(false);
    });

    it('labels the unit of the input', () => {
        expect(kpiUnitSuffix({ unit: 'money' }, labels)).toBe('$');
        expect(kpiUnitSuffix({ unit: 'weight_kg' }, labels)).toBe('kg');
        expect(kpiUnitSuffix({ unit: 'count' }, labels)).toBe('partners');
        expect(
            kpiUnitSuffix({ unit: 'count', count: { countingUnit: 'delivery-point' } }, labels),
        ).toBe('points');
    });
});
