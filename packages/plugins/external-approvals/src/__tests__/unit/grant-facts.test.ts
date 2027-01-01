import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { cappedIds, clampScopeSize, minorUnitsOf } from '../../approver-facts';
import { concessionOf, grantFactsBlock } from '../../grant/grant-facts';
import { buildGrantRequestBody, type GrantFacts } from '../../grant/grant-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: GrantFacts = {
    grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    ruleErpId: 'portal-6f1c2b9e',
    percent: 7,
    validTo: '2099-12-31',
    counterparties: [{ id: 1, erpId: 'cp-1', name: 'Customer 1' }],
    justification: 'Volume held steady',
    supersedesDiscountRuleId: null,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

// The fixtures name fixed validity dates; a fixed clock keeps them in the future whenever the suite runs.
beforeEach(() => {
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
});
afterAll(() => {
    vi.useRealTimers();
});

describe('approver fact helpers', () => {
    it('reads decimal amounts as whole minor units without floats', () => {
        expect(minorUnitsOf('123.45')).toBe(12_345);
        expect(minorUnitsOf('0.1')).toBe(10);
        expect(minorUnitsOf('7')).toBe(700);
        expect(minorUnitsOf('1.005')).toBeNull();
        expect(minorUnitsOf('abc')).toBeNull();
    });

    it('keeps the first 500 ids by id and clamps the scope size', () => {
        const ids = Array.from({ length: 700 }, (_, i) => `id-${String(699 - i).padStart(3, '0')}`);
        const capped = cappedIds(ids);
        expect(capped).toHaveLength(500);
        expect(capped[0]).toBe('id-000');
        expect(capped[499]).toBe('id-499');
        expect(clampScopeSize(5_000_000)).toBe(1_000_000);
        expect(clampScopeSize(-3)).toBe(0);
    });
});

describe('concession estimate of a grant', () => {
    it('sums the channel currency in minor units', () => {
        const lines = [{ currency: 'RUB', cost: '10.50' }];
        expect(concessionOf({ available: true, lines }, 'RUB')).toBe(1050);
    });

    it('is null, never zero, when the turnover could not be read', () => {
        expect(concessionOf({ available: false, lines: [] }, 'RUB')).toBeNull();
        expect(concessionOf(null, 'RUB')).toBeNull();
    });

    it('is null when the only figures are in another currency or malformed', () => {
        expect(
            concessionOf({ available: true, lines: [{ currency: 'USD', cost: '1.00' }] }, 'RUB'),
        ).toBeNull();
        expect(
            concessionOf({ available: true, lines: [{ currency: 'RUB', cost: 'x' }] }, 'RUB'),
        ).toBeNull();
    });

    it('is zero for a readable scope without turnover', () => {
        expect(concessionOf({ available: true, lines: [] }, 'RUB')).toBe(0);
    });
});

describe('discountGrant.facts of the request body', () => {
    it('sends the facts and passes the pinned schema', () => {
        const body = buildGrantRequestBody(
            {
                ...facts,
                approverFacts: {
                    concessionEstimate: 1050,
                    brandIds: ['m2', 'm1'],
                    categoryIds: [],
                    scopeSize: 1,
                },
            },
            options,
        );
        expect(body.discountGrant.facts).toEqual({
            concessionEstimate: 1050,
            brandIds: ['m1', 'm2'],
            categoryIds: [],
            scopeSize: 1,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends null for an unreadable estimate and caps the ids with the true scope size', () => {
        const brandIds = Array.from({ length: 501 }, (_, i) => `m${i}`);
        const body = buildGrantRequestBody(
            {
                ...facts,
                approverFacts: {
                    concessionEstimate: null,
                    brandIds,
                    categoryIds: [],
                    scopeSize: 900,
                },
            },
            options,
        );
        expect(body.discountGrant.facts?.concessionEstimate).toBeNull();
        expect(body.discountGrant.facts?.brandIds).toHaveLength(500);
        expect(body.discountGrant.facts?.scopeSize).toBe(900);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('builds the same body twice, and none without facts', () => {
        const withFacts = {
            ...facts,
            approverFacts: grantFactsBlock({
                concessionEstimate: 5,
                brandIds: [],
                categoryIds: [],
                scopeSize: 2,
            }),
        };
        expect(buildGrantRequestBody(withFacts, options)).toEqual(
            buildGrantRequestBody(withFacts, options),
        );
        expect(buildGrantRequestBody(facts, options).discountGrant).not.toHaveProperty('facts');
    });
});
