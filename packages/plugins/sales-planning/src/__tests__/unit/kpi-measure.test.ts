import { describe, expect, it } from 'vitest';

import { measureOf } from '../../kpi-measure';

describe('measureOf fact source', () => {
    it.each([undefined, null, '', '   '])('refuses %j as a missing source', factSource => {
        expect(() => measureOf({ additive: true, factSource })).toThrow('needs a fact source');
        expect(() => measureOf({ unit: 'weight_kg', additive: true, factSource })).toThrow(
            'needs a fact source',
        );
    });

    it('refuses an unsupported source and accepts a supported one', () => {
        expect(() => measureOf({ additive: true, factSource: 'magic' })).toThrow(
            'Unknown fact source',
        );
        expect(measureOf({ additive: true, factSource: 'gross-profit' }).factSource).toBe(
            'gross-profit',
        );
    });

    it('keeps the count source derived from the unit', () => {
        expect(measureOf({ unit: 'count', additive: false }).factSource).toBe('activeUnits');
    });
});

describe('measureOf weight KPI', () => {
    it('accepts the weight unit with the sold weight, additive as given', () => {
        expect(measureOf({ unit: 'weight_kg', additive: true, factSource: 'sold-weight' })).toEqual(
            {
                unit: 'weight_kg',
                additive: true,
                factSource: 'sold-weight',
                countParams: null,
            },
        );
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
