import { describe, expect, it } from 'vitest';

import {
    equipmentProblem,
    majorOf,
    minorOf,
    settlementActNoteNeeded,
} from '../../api/contractEquipment';

const form = (over: Partial<Parameters<typeof equipmentProblem>[0]> = {}) => ({
    equipmentValue: '10000.50',
    equipmentWriteOffPercent: '12.5',
    brandManufacturerId: 'brand-1',
    ...over,
});

describe('equipment form rules', () => {
    it('converts between the major units shown and the minor units stored', () => {
        expect(minorOf('10000.50')).toBe('1000050');
        expect(minorOf('5,5')).toBe('550');
        expect(minorOf('1.234')).toBeNull();
        expect(minorOf('abc')).toBeNull();
        expect(majorOf('1000050')).toBe('10000.50');
        expect(majorOf(null)).toBe('');
    });

    it('accepts an empty block and a complete one', () => {
        expect(
            equipmentProblem(form({ equipmentValue: '', equipmentWriteOffPercent: '' })),
        ).toBeNull();
        expect(equipmentProblem(form())).toBeNull();
    });

    it('names the first problem of an incomplete block', () => {
        expect(equipmentProblem(form({ equipmentValue: '0' }))).toBe('valueInvalid');
        expect(equipmentProblem(form({ equipmentWriteOffPercent: '' }))).toBe('percentInvalid');
        expect(equipmentProblem(form({ equipmentWriteOffPercent: '100.5' }))).toBe(
            'percentInvalid',
        );
        expect(equipmentProblem(form({ brandManufacturerId: '' }))).toBe('brandRequired');
    });
});

describe('settlementActNoteNeeded', () => {
    const today = new Date(2027, 0, 1);
    it('needs no note without a term end or at exactly three months', () => {
        expect(settlementActNoteNeeded(null, today)).toBe(false);
        expect(settlementActNoteNeeded('2027-04-01', today)).toBe(false);
        expect(settlementActNoteNeeded('2028-01-01', today)).toBe(false);
    });
    it('needs the note one day before three months and for a past term end', () => {
        expect(settlementActNoteNeeded('2027-03-31', today)).toBe(true);
        expect(settlementActNoteNeeded('2026-12-01', today)).toBe(true);
    });
});
