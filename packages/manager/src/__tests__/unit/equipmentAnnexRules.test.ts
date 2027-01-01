import { describe, expect, it } from 'vitest';
import {
    carryOverProblem,
    equipmentAnnexBlock,
    equipmentDescriptionProblem,
    settlementBlock,
} from '../../api/contractEquipment';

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

describe('settlement act rules', () => {
    it('allows the act only after the term and only once', () => {
        expect(settlementBlock({ annexTermTo: '2030-01-01' }, '2030-01-02')).toBeNull();
        expect(settlementBlock({ annexTermTo: '2030-01-01' }, '2030-01-01')).toBe('termRunning');
        expect(settlementBlock({ annexTermTo: '2020-01-01' }, '2030-01-01', true)).toBe(
            'awaitingApproval',
        );
        expect(
            settlementBlock({ settlement: 'return', annexTermTo: '2020-01-01' }, '2030-01-01'),
        ).toBe('settled');
    });

    it('checks the terms of the next annex', () => {
        const ok = {
            equipmentDescription: 'Fridge',
            brandManufacturerId: 'm1',
            writeOffPercent: '10',
            termFrom: '2031-01-01',
            termTo: '2033-12-31',
        };
        expect(carryOverProblem(ok)).toBeNull();
        expect(carryOverProblem({ ...ok, equipmentDescription: ' ' })).toBe('description');
        expect(carryOverProblem({ ...ok, brandManufacturerId: '' })).toBe('brand');
        expect(carryOverProblem({ ...ok, writeOffPercent: '101' })).toBe('percent');
        expect(carryOverProblem({ ...ok, termTo: '2030-01-01' })).toBe('term');
    });
});
