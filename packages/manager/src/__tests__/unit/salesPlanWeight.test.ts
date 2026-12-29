import { describe, expect, it } from 'vitest';

import {
    formatKilograms,
    gramsToInputText,
    isWeightKpi,
    parseKilograms,
} from '../../utils/salesPlanWeight';
import { kpiInput } from '../../api/salesPlanKpis';

describe('weight amounts', () => {
    it('reads kilograms with up to three places into grams', () => {
        expect(parseKilograms('1 234,5')).toBe(1234500);
        expect(parseKilograms('0.001')).toBe(1);
        expect(parseKilograms('1,234.567')).toBe(1234567);
        expect(parseKilograms('1.2345')).toBeNull();
        expect(parseKilograms('-3')).toBeNull();
        expect(parseKilograms('')).toBeNull();
    });

    it('reads a lone separator by the locale: the group mark is thousands, else decimal', () => {
        expect(parseKilograms('1,234', ',')).toBe(1_234_000);
        expect(parseKilograms('1.234', ',')).toBe(1234);
        expect(parseKilograms('1,234', '\u00a0')).toBe(1234);
        expect(parseKilograms('1,5', ',')).toBe(1500);
    });

    it('shows grams as kilograms and round-trips through the input text', () => {
        expect(formatKilograms(1500)).toMatch(/^1[.,\s\u00a0]?5$/);
        expect(parseKilograms(gramsToInputText(1234567))).toBe(1234567);
    });

    it('knows a weight KPI and sends its fixed source, additive', () => {
        expect(isWeightKpi({ unit: 'weight_kg' })).toBe(true);
        expect(isWeightKpi({ unit: 'money' })).toBe(false);
        const input = kpiInput({
            code: 'kg-total',
            name: 'Weight total',
            unit: 'weight_kg',
            additive: false,
            factSource: 'turnover',
            threshold: '',
            countingUnit: 'partner',
            setCodes: [],
            validFromMonth: '',
            validToMonth: '',
        });
        expect(input).toMatchObject({
            unit: 'weight_kg',
            additive: true,
            factSource: 'sold-weight',
        });
    });
});
