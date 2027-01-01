import { describe, expect, it } from 'vitest';
import { equipmentAnnexBlock, equipmentDescriptionProblem } from '../../api/contractEquipment';

const ready = {
    equipmentValueMinor: '100000',
    equipmentWriteOffPercent: '10.00',
    brandManufacturerId: 'm1',
    validTo: '2030-01-01',
};

describe('equipment annex rules', () => {
    it('allows the issue only for a contract with the value, percent, brand and term', () => {
        expect(equipmentAnnexBlock(ready)).toBeNull();
        expect(equipmentAnnexBlock({ ...ready, equipmentValueMinor: null })).toBe('noEquipment');
        expect(equipmentAnnexBlock({ ...ready, equipmentWriteOffPercent: '' })).toBe('noEquipment');
        expect(equipmentAnnexBlock({ ...ready, brandManufacturerId: null })).toBe('noBrand');
        expect(equipmentAnnexBlock({ ...ready, validTo: null })).toBe('noTerm');
    });

    it('requires a description of bounded length', () => {
        expect(equipmentDescriptionProblem('  ')).toBe('required');
        expect(equipmentDescriptionProblem('Fridge, 2 pcs')).toBeNull();
        expect(equipmentDescriptionProblem('x'.repeat(4001))).toBe('tooLong');
    });
});
