import { describe, expect, it } from 'vitest';

import type { RebateFactPort } from '../../rebate-fact-source';
import { measureRebate } from '../../rebate-measure';
import { measuredProgress, volumeOf, volumeScale } from '../../rebate-volume';

const ctx = {} as never;
const SCALE = [
    { threshold: 1000, ratePercent: 2 },
    { threshold: 5000, ratePercent: 4 },
];
const owner = { kind: 'agreement', uuid: 'a' } as const;
const document = { partnerUuid: 'p', currency: 'RUB', metric: 'volume', scale: SCALE };
const facts = (volumeKg: number | null): RebateFactPort =>
    ({
        volume: async () =>
            volumeKg === null
                ? null
                : { volumeKg, amount: 900_000, unweighedAmount: 0, dataDate: new Date() },
    }) as unknown as RebateFactPort;
const measure = (volumeKg: number | null): ReturnType<typeof measureRebate> =>
    measureRebate(facts(volumeKg), ctx, document, '2027-01-01', '2027-03-31', owner);

describe('volume metric', () => {
    it('takes the step by kilograms and pays its rate on the money turnover', async () => {
        const fact = await measure(5000);
        expect(fact).toMatchObject({ amount: 900_000, volumeKg: 5000 });
        expect(fact?.scale).toEqual([{ threshold: 0, ratePercent: 4 }]);
        expect(volumeScale(SCALE, 999.999)).toEqual([]);
        expect(volumeScale(SCALE, -10)).toEqual([]);
    });

    it('is an unknown fact without a volume, never zero kilograms', async () => {
        expect(await measure(null)).toBeNull();
    });

    it('leaves goods without a weight out of the kilograms and the money', () => {
        const lines = [2500, -500, null].map(weightGrams => ({ weightGrams, baseAmount: 100 }));
        expect(volumeOf(lines as never)).toEqual({
            volumeKg: 2,
            amount: 200,
            unweighedAmount: 100,
        });
    });

    it('measures the steps in kilograms', async () => {
        const fact = await measure(1000.5);
        expect(measuredProgress(fact as never, SCALE, null)).toMatchObject({
            ratePercent: 2,
            currentStep: 0,
            nextThreshold: 5000,
            missingToNext: 3999.5,
            goalPercent: null,
            volumeKg: 1000.5,
        });
    });
});
