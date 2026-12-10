import { describe, expect, it } from 'vitest';

import type { ContractLimitState } from '../../limit-change/contract-limit-caps';
import { staleReason } from '../../limit-change/contract-limit-stale-check';
import type { LimitState } from '../../limit-change/contract-limit-state.service';
import type { ContractLimitChangeLine } from '../../entities/contract-limit-change-request.entity';

const contract = (over: Partial<ContractLimitState> = {}): ContractLimitState => ({
    id: 1,
    erpId: 'c1',
    name: 'Main',
    isActive: true,
    controlledIndividually: false,
    limitMinor: 100_000,
    debtDays: 30,
    isMain: true,
    ...over,
});

const stateOf = (states: ContractLimitState[], partner: LimitState['partner'] = null): LimitState =>
    ({
        states,
        partner,
        contracts: states.map(s => ({ id: s.id, number: `N-${s.id}` })),
    }) as unknown as LimitState;

const line = (over: Partial<ContractLimitChangeLine> = {}): ContractLimitChangeLine => ({
    level: 'contract',
    subjectId: '1',
    contractId: 1,
    name: 'Main',
    currentLimit: 1000,
    requestedLimit: 1500,
    currentDebtDays: 30,
    requestedDebtDays: 30,
    ...over,
});

describe('staleReason', () => {
    it('is null when nothing moved and no cap breaks', () => {
        expect(staleReason(stateOf([contract()]), [line()])).toBeNull();
    });

    it('CONTRACT_MISSING names the contract', () => {
        expect(staleReason(stateOf([]), [line()])).toMatchObject({
            code: 'CONTRACT_MISSING',
            text: 'Contract "Main" no longer exists',
            facts: [{ contractName: 'Main' }],
        });
    });

    it.each([
        ['amount', { limitMinor: 90_000 }, line()],
        ['days', { debtDays: 10 }, line({ requestedLimit: 1000, requestedDebtDays: 45 })],
    ])('BASELINE_CHANGED reports the %s figure and the contract number', (figure, now, l) => {
        expect(staleReason(stateOf([contract(now)]), [l])).toMatchObject({
            code: 'BASELINE_CHANGED',
            facts: [{ contractName: 'Main', contractNumber: 'N-1', figure }],
        });
    });

    it('CAP_EXCEEDED carries the cap level, figure and excess and keeps the English text', () => {
        const partner = {
            partnerId: 1,
            amountMinor: 120_000,
            termDays: null,
            otherCounterpartiesMinor: 0,
        };
        const out = staleReason(stateOf([contract()], partner), [line()]);
        expect(out).toMatchObject({
            code: 'CAP_EXCEEDED',
            facts: [{ capLevel: 'partner', figure: 'amount', exceededBy: 300 }],
        });
        expect(out?.text).toMatch(/exceed the partner amount by 300/);
    });
});
