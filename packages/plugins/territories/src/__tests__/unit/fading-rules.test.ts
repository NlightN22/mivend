import { describe, expect, it } from 'vitest';

import { decimalToMinor, toUnitSort } from '../../fading/fading-rules';

describe('toUnitSort', () => {
    it('defaults to the largest gap first and maps only the orders the service offers', () => {
        expect(toUnitSort(null)).toBe('GAPS_SINCE_LAST_DESC');
        expect(toUnitSort({ field: 'lastShipmentDate', dir: 'ASC' })).toBe('LAST_SHIPMENT_ASC');
        expect(toUnitSort({ field: 'lastShipmentDate', dir: 'DESC' })).toBe('LAST_SHIPMENT_DESC');
    });

    it('days since is the last shipment turned around', () => {
        expect(toUnitSort({ field: 'daysSince', dir: 'DESC' })).toBe('LAST_SHIPMENT_ASC');
        expect(toUnitSort({ field: 'daysSince', dir: 'ASC' })).toBe('LAST_SHIPMENT_DESC');
    });

    it('refuses an order the service does not have', () => {
        expect(() => toUnitSort({ field: 'gapsSinceLast', dir: 'ASC' })).toThrow('Cannot sort');
    });
});

describe('decimalToMinor', () => {
    it.each([
        ['100.50', 10050],
        ['0', 0],
        ['7.5', 750],
        ['-12.05', -1205],
        ['1234567.89', 123456789],
    ])('%s is %i minor units', (value, minor) => {
        expect(decimalToMinor(value)).toBe(minor);
    });

    it('rejects a figure it cannot read instead of guessing', () => {
        expect(() => decimalToMinor('1,5')).toThrow();
        expect(() => decimalToMinor('')).toThrow();
    });
});
