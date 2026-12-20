import { describe, expect, it } from 'vitest';

import { consumedOf, leftOutOf } from '../../commitment-consumed';
import { assertValidCommitment } from '../../contract-commitment';
import type { ConsumptionFigure } from '../../contract-consumption.port';

const figure = (patch: Partial<ConsumptionFigure>): ConsumptionFigure => ({
    currency: 'RUB',
    quantity: '0',
    amount: '0',
    ...patch,
});

describe('weight commitment figures', () => {
    it('sums kilograms net of returns, whatever the currency', () => {
        const figures = [
            figure({ weightKg: '120.500', quantity: '7' }),
            figure({ currency: 'USD', weightKg: '-20.250' }),
        ];
        expect(consumedOf('weight', 'RUB', figures)).toBe('100.250');
        expect(consumedOf('volume', 'RUB', figures)).toBe('7.000');
    });

    it('adds up what was left out per currency and says nothing when all was counted', () => {
        const leftOut = (
            amount: string,
            lines: number,
        ): NonNullable<ConsumptionFigure['leftOut']> => ({
            lines,
            unknownDocuments: 0,
            amounts: [{ currency: 'RUB', amount }],
        });
        expect(
            leftOutOf([
                figure({ leftOut: leftOut('10.10', 1) }),
                figure({ leftOut: leftOut('-0.10', 2) }),
            ]),
        ).toEqual({
            lines: 3,
            unknownDocuments: 0,
            amounts: [{ currency: 'RUB', amount: '10.000' }],
        });
        expect(
            leftOutOf([figure({ leftOut: { lines: 0, unknownDocuments: 0, amounts: [] } })]),
        ).toBe(null);
    });

    it('accepts a weight target with up to three fraction digits', () => {
        const shape = { kind: 'weight', scope: 'contract', mode: 'target', target: '10.125' };
        const term = { validFrom: null, validTo: null };
        expect(() => assertValidCommitment(shape, term)).not.toThrow();
        expect(() => assertValidCommitment({ ...shape, target: '1.0001' }, term)).toThrow();
    });
});
