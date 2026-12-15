import { describe, it, expect } from 'vitest';
import { RebateReserveUnreadableError } from '@mivend/plugin-rebate';

import { reserveFromBase } from '../../floor-reserve';

describe('reserveFromBase', () => {
    it('is a share of the sale price: floor = ceil(base / (1 - r))', () => {
        expect(reserveFromBase(900, 100_000)).toBe(100);
        expect(reserveFromBase(1000, 100_000)).toBe(112);
    });

    it('is zero without a rate and rounds the floor up to a whole minor unit', () => {
        expect(reserveFromBase(1000, 0)).toBe(0);
        expect(reserveFromBase(1, 10_000)).toBe(1);
    });

    it('fails closed at 100 percent or more', () => {
        expect(() => reserveFromBase(1000, 1_000_000)).toThrow(RebateReserveUnreadableError);
        expect(() => reserveFromBase(1000, 1_200_000)).toThrow(RebateReserveUnreadableError);
    });
});
