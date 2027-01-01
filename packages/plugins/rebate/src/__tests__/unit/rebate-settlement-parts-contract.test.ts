import { describe, expect, it } from 'vitest';

import { pickContract } from '../../rebate-settlement-parts';

describe('pickContract', () => {
    it('takes a contract in the settlement currency', () => {
        expect(pickContract([{ erpId: 'k1', currency: 'RUB' }], 'RUB')).toEqual({
            erpId: 'k1',
            currencyMismatch: false,
        });
    });

    it('takes a contract of unknown currency', () => {
        expect(pickContract([{ erpId: 'k1', currency: null }], 'RUB').erpId).toBe('k1');
    });

    it('prefers the first acceptable contract over an earlier one in another currency', () => {
        const rows = [
            { erpId: 'main', currency: 'USD' },
            { erpId: 'k2', currency: 'RUB' },
        ];
        expect(pickContract(rows, 'RUB').erpId).toBe('k2');
    });

    it('reports a mismatch when every contract has another currency', () => {
        expect(pickContract([{ erpId: 'k1', currency: 'USD' }], 'RUB')).toEqual({
            erpId: null,
            currencyMismatch: true,
        });
    });

    it('is not a mismatch when there is no contract at all', () => {
        expect(pickContract([], 'RUB')).toEqual({ erpId: null, currencyMismatch: false });
    });

    it('compares currency codes ignoring case and spaces', () => {
        expect(pickContract([{ erpId: 'k1', currency: ' rub ' }], 'RUB').erpId).toBe('k1');
        expect(pickContract([{ erpId: 'k1', currency: 'RUB' }], 'rub').erpId).toBe('k1');
    });
});
