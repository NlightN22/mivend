import { describe, expect, it } from 'vitest';

import { buildPlan, parseRequests } from '../../limit-change/contract-limit-plan';
import type { LimitState } from '../../limit-change/contract-limit-state.service';

const state = (currency2 = 'RUB'): LimitState => ({
    contracts: [
        { id: 1, currency: 'RUB' },
        { id: 2, currency: currency2 },
    ] as never,
    states: [
        {
            id: 1,
            erpId: 'c1',
            name: 'Main',
            isActive: true,
            controlledIndividually: false,
            limitMinor: 100_000,
            debtDays: 30,
            isMain: true,
        },
        {
            id: 2,
            erpId: 'c2',
            name: 'Second',
            isActive: true,
            controlledIndividually: false,
            limitMinor: 50_000,
            debtDays: 14,
            isMain: false,
        },
    ],
    partner: null,
});
const cp = { erpId: 'cp', name: 'Customer' };

describe('parseRequests', () => {
    it('refuses empty, repeated, malformed and out of range lines', () => {
        expect(() => parseRequests([])).toThrow(/1 to 99/);
        expect(() => parseRequests([{ contractId: '1' }])).toThrow(/limit or a number of days/);
        expect(() => parseRequests([{ contractId: '1', requestedLimit: '1.234' }])).toThrow(
            /2 decimals/,
        );
        expect(() => parseRequests([{ contractId: '1', requestedDebtDays: 40_000 }])).toThrow(
            /days/,
        );
        expect(() =>
            parseRequests([
                { contractId: '1', requestedDebtDays: 1 },
                { contractId: '1', requestedDebtDays: 2 },
            ]),
        ).toThrow(/more than once/);
    });
});

describe('buildPlan', () => {
    it('adds exactly one derived counterparty line with the sum and the main days', () => {
        const plan = buildPlan(
            state(),
            parseRequests([{ contractId: '2', requestedLimit: '800' }]),
            cp,
            'RUB',
        );
        expect(plan.lines.map(l => l.level)).toEqual(['counterparty', 'contract']);
        expect(plan.lines[0]).toMatchObject({
            currentLimit: 1500,
            requestedLimit: 1800,
            currentDebtDays: 30,
            requestedDebtDays: 30,
        });
        expect(plan.currency).toBe('RUB');
    });

    it('refuses a request that changes nothing, mixed currencies and an unknown contract', () => {
        expect(() =>
            buildPlan(
                state(),
                parseRequests([{ contractId: '2', requestedLimit: '500' }]),
                cp,
                'RUB',
            ),
        ).toThrow(/nothing/);
        expect(() =>
            buildPlan(
                state('USD'),
                parseRequests([
                    { contractId: '1', requestedLimit: '1' },
                    { contractId: '2', requestedLimit: '1' },
                ]),
                cp,
                'RUB',
            ),
        ).toThrow(/one currency/);
        expect(() =>
            buildPlan(
                state(),
                parseRequests([{ contractId: '9', requestedLimit: '1' }]),
                cp,
                'RUB',
            ),
        ).toThrow(/not found/);
    });
});
