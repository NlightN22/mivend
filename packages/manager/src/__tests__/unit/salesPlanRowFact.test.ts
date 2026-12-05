import { describe, expect, it } from 'vitest';
import { customerRowFigures } from '../../utils/salesPlanRowFact';

describe('customerRowFigures', () => {
    it("measures the customer's fact once against the summed plan of the row's lines", () => {
        expect(customerRowFigures(1000, 400)).toEqual({ fact: 400, gap: -600 });
        expect(customerRowFigures(0, 0)).toEqual({ fact: 0, gap: 0 });
    });

    it('gives neither fact nor gap when the fact is missing or not loaded', () => {
        expect(customerRowFigures(1000, null)).toEqual({ fact: null, gap: null });
        expect(customerRowFigures(1000, undefined)).toEqual({ fact: null, gap: null });
    });
});
