import { describe, expect, it } from 'vitest';

import { chooseOrderContract } from '../../order-contract-rule';
interface ContractResult {
    erpId: string | null;
    counterpartyId: string;
    organizationId: string;
    isActive: boolean;
    validTo?: string | null;
}

const contract = (
    erpId: string | null,
    over: Partial<Parameters<typeof chooseOrderContract>[1]> = {},
): ContractResult => ({
    erpId,
    counterpartyId: 'cp-1',
    organizationId: 'org-1',
    isActive: true,
    ...over,
});

describe('chooseOrderContract', () => {
    it('keeps the selected contract while it is still valid', () => {
        expect(chooseOrderContract('cp-1', contract('picked'), contract('main'))?.erpId).toBe(
            'picked',
        );
    });

    it('falls back to the main contract when nothing was selected', () => {
        expect(chooseOrderContract('cp-1', null, contract('main'))?.erpId).toBe('main');
    });

    it.each([
        ['inactive', { isActive: false }],
        ['of another counterparty', { counterpartyId: 'cp-2' }],
        ['without an organization', { organizationId: '' }],
    ])('ignores a selected contract that is %s and uses the main one', (_name, over) => {
        expect(chooseOrderContract('cp-1', contract('picked', over), contract('main'))?.erpId).toBe(
            'main',
        );
    });

    it('returns null when neither the selected nor the main contract is usable', () => {
        expect(
            chooseOrderContract('cp-1', contract('picked', { isActive: false }), null),
        ).toBeNull();
        expect(
            chooseOrderContract('cp-1', null, contract('main', { organizationId: '' })),
        ).toBeNull();
    });

    describe('fallback to another active contract', () => {
        const pick = (candidates: ReturnType<typeof contract>[]): string | undefined =>
            chooseOrderContract('cp-1', null, contract('main', { isActive: false }), candidates)
                ?.erpId;

        it('keeps the main contract when it is active', () => {
            expect(
                chooseOrderContract('cp-1', null, contract('main'), [contract('other')])?.erpId,
            ).toBe('main');
        });

        it('takes the later end date, a contract with no end date being the latest', () => {
            expect(
                pick([
                    contract('a', { validTo: '2026-01-01' }),
                    contract('b', { validTo: '2027-01-01' }),
                ]),
            ).toBe('b');
            expect(
                pick([contract('a', { validTo: '2027-01-01' }), contract('b', { validTo: null })]),
            ).toBe('b');
        });

        it('breaks an end-date tie by the lowest erpId', () => {
            expect(
                pick([
                    contract('c', { validTo: '2027-01-01' }),
                    contract('b', { validTo: '2027-01-01' }),
                ]),
            ).toBe('b');
        });

        it('is independent of the order of the candidates', () => {
            const a = contract('a', { validTo: '2027-01-01' });
            const b = contract('b', { validTo: '2027-01-01' });
            expect(pick([a, b])).toBe(pick([b, a]));
        });

        it('skips inactive, foreign and organization-less candidates and blocks when none is left', () => {
            expect(
                pick([
                    contract('off', { isActive: false }),
                    contract('foreign', { counterpartyId: 'cp-2' }),
                    contract('no-org', { organizationId: '' }),
                ]),
            ).toBeUndefined();
        });

        it('lets a still-valid stored selection win over every fallback', () => {
            expect(
                chooseOrderContract('cp-1', contract('picked'), null, [contract('other')])?.erpId,
            ).toBe('picked');
        });
    });
});

describe('a contract awaiting the ERP', () => {
    it('is never chosen for an order', () => {
        const awaiting = contract(null);
        expect(chooseOrderContract('cp-1', awaiting, awaiting, [awaiting])).toBeNull();
    });
});
