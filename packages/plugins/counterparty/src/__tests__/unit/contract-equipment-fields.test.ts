import { describe, expect, it } from 'vitest';

import {
    assertValidEquipment,
    normalizeEquipment,
    type ContractEquipmentValues,
} from '../../contract-equipment-fields';

const NON_CREDIT = new Set(['equipment']);
const ok: ContractEquipmentValues = {
    contractType: 'equipment',
    brandManufacturerId: 'brand-1',
    equipmentValueMinor: '1000000',
    equipmentWriteOffPercent: '12.50',
};
const check = (patch: Partial<ContractEquipmentValues>): void =>
    assertValidEquipment({ ...ok, ...patch }, NON_CREDIT);

describe('equipment contract fields', () => {
    it('accepts a complete set on a non-credit type and nothing on any type', () => {
        expect(() => check({})).not.toThrow();
        expect(() =>
            check({
                contractType: 'goods',
                equipmentValueMinor: null,
                equipmentWriteOffPercent: null,
            }),
        ).not.toThrow();
    });

    it('refuses the terms on a credit type', () => {
        expect(() => check({ contractType: 'goods' })).toThrow(/non-credit/);
    });

    it('needs the value, the percent from 0 to 100 and a brand together', () => {
        expect(() => check({ equipmentValueMinor: null })).toThrow(/value/);
        expect(() => check({ equipmentValueMinor: '0' })).toThrow(/value/);
        expect(() => check({ equipmentValueMinor: '1'.repeat(16) })).toThrow(/15 digits/);
        expect(() => check({ equipmentValueMinor: '9'.repeat(15) })).not.toThrow();
        expect(() => check({ equipmentWriteOffPercent: null })).toThrow(/percent/);
        expect(() => check({ equipmentWriteOffPercent: '100.01' })).toThrow(/percent/);
        expect(() => check({ equipmentWriteOffPercent: '1.234' })).toThrow(/percent/);
        expect(() => check({ brandManufacturerId: null })).toThrow(/brand/);
    });

    it('normalizes blanks to clear and the percent to two decimals', () => {
        expect(
            normalizeEquipment({ equipmentValueMinor: ' ', equipmentWriteOffPercent: '7.5' }),
        ).toEqual({ equipmentValueMinor: null, equipmentWriteOffPercent: '7.50' });
        expect(normalizeEquipment({})).toEqual({});
    });
});
