import { describe, expect, it } from 'vitest';

import {
    assertValidCommitment,
    commitmentFigure,
    effectivePeriod,
    sumDecimals,
} from '../../contract-commitment';

const term = { validFrom: '2026-01-01', validTo: '2026-12-31' };
const base = { kind: 'volume', scope: 'contract', target: '100', mode: 'target' };

describe('assertValidCommitment', () => {
    it('accepts a whole-contract commitment and a brand and category one', () => {
        expect(() => assertValidCommitment(base, term)).not.toThrow();
        expect(() =>
            assertValidCommitment({ ...base, scope: 'brand', brandManufacturerId: 'b1' }, term),
        ).not.toThrow();
        expect(() =>
            assertValidCommitment({ ...base, scope: 'category', productCategoryId: 'c1' }, term),
        ).not.toThrow();
    });

    it.each([
        [{ kind: 'weight' }, /Unknown commitment kind/],
        [{ scope: 'region' }, /Unknown commitment scope/],
        [{ mode: 'soft' }, /Unknown commitment mode/],
        [{ target: '0' }, /positive/],
        [{ target: '-5' }, /positive/],
        [{ target: '1e3' }, /positive/],
        [{ target: '1.2345' }, /fraction digits/],
        [{ kind: 'amount', target: '10.123' }, /fraction digits/],
        [{ scope: 'brand' }, /must match the commitment scope/],
        [{ brandManufacturerId: 'b1' }, /must match the commitment scope/],
        [{ scope: 'category', productCategoryId: 'c', brandManufacturerId: 'b' }, /must match/],
        [{ validFrom: '2026-02-01' }, /both ends of the commitment period/],
        [{ validFrom: '2026-03-01', validTo: '2026-02-01' }, /starts after it ends/],
        [{ validFrom: '2025-12-31', validTo: '2026-02-01' }, /inside the contract term/],
        [{ validFrom: '2026-02-01', validTo: '2027-01-01' }, /inside the contract term/],
    ])('refuses %j', (patch, message) => {
        expect(() => assertValidCommitment({ ...base, ...patch }, term)).toThrow(message);
    });

    it('accepts a period inside the term, including the term ends', () => {
        expect(() =>
            assertValidCommitment(
                { ...base, validFrom: '2026-01-01', validTo: '2026-12-31' },
                term,
            ),
        ).not.toThrow();
    });

    it('refuses an explicit period on a contract without a term', () => {
        expect(() =>
            assertValidCommitment(
                { ...base, validFrom: '2026-02-01', validTo: '2026-03-01' },
                { validFrom: null, validTo: null },
            ),
        ).toThrow(/no term/);
        expect(() => assertValidCommitment(base, { validFrom: null, validTo: null })).not.toThrow();
    });
});

describe('effectivePeriod', () => {
    it('defaults to the contract term and prefers the explicit period', () => {
        expect(effectivePeriod({}, term)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
        expect(effectivePeriod({ validFrom: '2026-02-01', validTo: '2026-03-01' }, term)).toEqual({
            from: '2026-02-01',
            to: '2026-03-01',
        });
        expect(effectivePeriod({}, { validFrom: null, validTo: null })).toBeNull();
    });
});

describe('arithmetic', () => {
    it('adds decimals exactly', () => {
        expect(sumDecimals(['0.1', '0.2'])).toBe('0.300');
        expect(sumDecimals([])).toBe('0.000');
        expect(sumDecimals(['1000000000000.005', '-0.005'])).toBe('1000000000000.000');
    });

    it('gives consumed, remaining and a one-digit percent', () => {
        expect(commitmentFigure('1000', '250')).toEqual({
            consumed: '250.000',
            remaining: '750.000',
            percent: '25.0',
        });
        expect(commitmentFigure('3', '1').percent).toBe('33.3');
        expect(commitmentFigure('3', '2').percent).toBe('66.7');
    });

    it('keeps the percent above 100 and the remainder at zero once exceeded', () => {
        expect(commitmentFigure('100', '150.5')).toEqual({
            consumed: '150.500',
            remaining: '0.000',
            percent: '150.5',
        });
    });

    it('never shows a negative percent or a remainder above the target (net returns)', () => {
        expect(commitmentFigure('100', '-20')).toEqual({
            consumed: '-20.000',
            remaining: '120.000',
            percent: '0.0',
        });
    });
});

describe('a stored amount target', () => {
    it('is valid with the trailing zeros of the numeric column', () => {
        const shape = { kind: 'amount', scope: 'contract', mode: 'target', target: '100.500' };
        const term = { validFrom: null, validTo: null };
        expect(() => assertValidCommitment(shape, term)).not.toThrow();
        expect(() => assertValidCommitment({ ...shape, target: '1.005' }, term)).toThrow();
    });
});
