import { describe, expect, it } from 'vitest';

import {
    type ClosableContract,
    isDueForClosing,
    isDueForReopening,
} from '../../contract-close-rules';
import { ContractDependentRegistry } from '../../contract-dependent.registry';

const ended: ClosableContract = {
    isActive: true,
    autoRenewal: false,
    validTo: '2026-12-31',
    finishedOn: null,
};

describe('isDueForClosing', () => {
    it('is due from the day after the inclusive end date', () => {
        expect(isDueForClosing(ended, '2026-12-31')).toBe(false);
        expect(isDueForClosing(ended, '2027-01-01')).toBe(true);
    });

    it.each<[string, Partial<ClosableContract>]>([
        ['automatic renewal', { autoRenewal: true }],
        ['no term', { validTo: null }],
        ['a terminated contract', { isActive: false }],
        ['a finished contract', { finishedOn: '2026-12-31' }],
    ])('is never due with %s', (_name, patch) => {
        expect(isDueForClosing({ ...ended, ...patch }, '2027-06-01')).toBe(false);
    });
});

describe('isDueForReopening', () => {
    const finished: ClosableContract = { ...ended, finishedOn: '2026-12-31' };

    it('reopens when the term runs again or the contract renews by itself', () => {
        expect(isDueForReopening(finished, '2027-01-01')).toBe(false);
        expect(isDueForReopening({ ...finished, validTo: '2027-01-01' }, '2027-01-01')).toBe(true);
        expect(isDueForReopening({ ...finished, autoRenewal: true }, '2027-01-01')).toBe(true);
        expect(isDueForReopening({ ...ended, validTo: '2028-01-01' }, '2027-01-01')).toBe(false);
    });
});

describe('ContractDependentRegistry', () => {
    it('lists the reasons of open dependents only and refuses a duplicate', async () => {
        const registry = new ContractDependentRegistry();
        registry.register({ reason: 'open-rebate-agreement', isOpen: async () => true });
        registry.register({ reason: 'open-limit-change', isOpen: async () => false });
        await expect(registry.openReasons({} as never, {} as never, '2027-01-01')).resolves.toEqual(
            ['open-rebate-agreement'],
        );
        expect(() =>
            registry.register({ reason: 'open-limit-change', isOpen: async () => false }),
        ).toThrow(/Duplicate/);
    });
});
