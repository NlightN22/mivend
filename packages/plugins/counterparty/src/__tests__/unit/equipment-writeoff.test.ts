import { describe, expect, it } from 'vitest';

import { equipmentWriteOff } from '../../equipment-writeoff';

const base = {
    valueMinor: 1_000_000,
    percent: '10.00',
    turnoverMinor: 2_500_000,
    validTo: '2030-01-01',
    today: '2027-06-01',
};

describe('equipmentWriteOff', () => {
    it('writes off the percent of the brand turnover and keeps the rest', () => {
        expect(equipmentWriteOff(base)).toEqual({
            writtenOffMinor: 250_000,
            remainingMinor: 750_000,
            termEnded: false,
            shortfallMinor: null,
        });
    });

    it('rounds the share down to whole minor units', () => {
        expect(
            equipmentWriteOff({ ...base, turnoverMinor: 1_005, percent: '33.33' }),
        ).toMatchObject({ writtenOffMinor: 334 });
    });

    it('never writes off more than the value', () => {
        expect(equipmentWriteOff({ ...base, turnoverMinor: 99_000_000 })).toMatchObject({
            writtenOffMinor: 1_000_000,
            remainingMinor: 0,
        });
    });

    it('reports the shortfall only once the term has ended and something remains', () => {
        const ended = { ...base, today: '2030-01-02' };
        expect(equipmentWriteOff(ended)).toMatchObject({
            termEnded: true,
            shortfallMinor: 750_000,
        });
        expect(
            equipmentWriteOff({ ...ended, turnoverMinor: 99_000_000 }).shortfallMinor,
        ).toBeNull();
        expect(equipmentWriteOff({ ...base, today: '2030-01-01' }).termEnded).toBe(false);
    });
});
