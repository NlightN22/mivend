import { describe, expect, it } from 'vitest';

import { measureOf } from '../../kpi-measure';
import { assertNoWeightPart } from '../../weight-kpi';

describe('measureOf weight KPI', () => {
    it('accepts the weight unit with the sold weight or no source, additive as given', () => {
        expect(measureOf({ unit: 'weight_kg', additive: true, factSource: 'sold-weight' })).toEqual(
            {
                unit: 'weight_kg',
                additive: true,
                factSource: 'sold-weight',
                countParams: null,
            },
        );
        expect(measureOf({ unit: 'weight_kg', additive: true }).factSource).toBeNull();
    });

    it('refuses a money source on a weight KPI and the sold weight on any other unit', () => {
        expect(() =>
            measureOf({ unit: 'weight_kg', additive: true, factSource: 'turnover' }),
        ).toThrow('A weight KPI reads the sold weight');
        expect(() =>
            measureOf({ unit: 'money', additive: true, factSource: 'sold-weight' }),
        ).toThrow('The sold weight belongs to a weight KPI');
        expect(() =>
            measureOf({ unit: 'count', additive: false, factSource: 'sold-weight' }),
        ).toThrow('A count KPI counts active units');
    });

    it('keeps money and count behavior unchanged', () => {
        expect(measureOf({ additive: true, factSource: 'turnover' }).unit).toBe('money');
        expect(measureOf({ unit: 'count', additive: true }).additive).toBe(false);
    });
});

describe('assertNoWeightPart', () => {
    const kpis = { turnover: { unit: 'money' }, kg: { unit: 'weight_kg' } };

    it('refuses a part that holds a weight metric and lets money parts through', () => {
        expect(() => assertNoWeightPart(kpis, [{ metric: 'turnover' }, { metric: 'kg' }])).toThrow(
            'cannot be sent for approval yet',
        );
        expect(() => assertNoWeightPart(kpis, [{ metric: 'turnover' }])).not.toThrow();
        expect(() => assertNoWeightPart(undefined, [{ metric: 'kg' }])).not.toThrow();
    });
});
