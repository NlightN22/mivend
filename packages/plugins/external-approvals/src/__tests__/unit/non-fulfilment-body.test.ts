import { describe, expect, it } from 'vitest';

import {
    buildNonFulfilmentBody,
    nonFulfilmentState,
    type NonFulfilmentBody,
    type NonFulfilmentFacts,
} from '../../commitment-non-fulfilment/non-fulfilment-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
const facts: NonFulfilmentFacts = {
    commitmentUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    commitmentNumber: '1000000042',
    kind: 'amount',
    scope: 'all',
    target: '1000.50',
    consumed: '400.25',
    currency: 'RUB',
    contractId: 7,
    partnerName: 'Partner 1',
    periodStart: '2026-10-01',
    periodEnd: '2026-12-31',
    managerErpId: 'mgr-1',
    initiatorErpId: 'mgr-1',
};
const build = (over: Partial<NonFulfilmentFacts> = {}, version = 1): NonFulfilmentBody | null =>
    buildNonFulfilmentBody({ ...facts, ...over }, version, options);

describe('commitment non-fulfilment body', () => {
    it('maps the facts and passes the contract of the approvals service', () => {
        const body = build();
        expect(body).toMatchObject({
            approvalType: 'commitment.non-fulfilment',
            documentId: facts.commitmentUuid,
            documentNumber: '1000000042',
            documentVersion: 1,
            initiator: { system: 'erp', id: 'mgr-1' },
            documentUrl: 'https://manager.example.com/contracts/7',
        });
        expect(body?.commitmentNonFulfilment.results).toEqual([
            {
                metric: 'Purchase amount, RUB',
                planned: 100050,
                actual: 40025,
                ratio: 0.4,
                state: 'partial',
                url: 'https://manager.example.com/contracts/7',
            },
        ]);
        expect(body?.commitmentNonFulfilment.commitments).toHaveLength(1);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('keeps quantities and kilograms as plain numbers', () => {
        const weight = build({ kind: 'weight', target: '500', consumed: '0' });
        expect(weight?.commitmentNonFulfilment.results[0]).toMatchObject({
            metric: 'Weight bought, kg',
            planned: 500,
            actual: 0,
            ratio: 0,
            state: 'missed',
        });
        expect(build({ kind: 'volume' })?.commitmentNonFulfilment.results[0].planned).toBe(1000.5);
    });

    it('derives the state from the figures and never sends a negative ratio', () => {
        expect(nonFulfilmentState(100, 100)).toBe('met');
        expect(nonFulfilmentState(100, 130)).toBe('met');
        expect(nonFulfilmentState(100, 1)).toBe('partial');
        expect(nonFulfilmentState(100, 0)).toBe('missed');
        const odd = build({ consumed: '-5' });
        expect(odd?.commitmentNonFulfilment.results[0]).toMatchObject({ actual: 0, ratio: 0 });
    });

    it('files nothing without a digit number, an own https link, a partner or an initiator', () => {
        expect(build({ commitmentNumber: 'C-12' })).toBeNull();
        expect(build({ commitmentNumber: '1'.repeat(19) })).toBeNull();
        expect(build({ partnerName: '  ' })).toBeNull();
        expect(build({ initiatorErpId: '' })).toBeNull();
        const base = { ...options, managerPublicUrl: 'http://manager.example.com' };
        expect(buildNonFulfilmentBody(facts, 1, base)).toBeNull();
        expect(buildNonFulfilmentBody(facts, 1, { sourceId: 'mivend' })).toBeNull();
    });

    it('names the counterparty manager as the participant and omits it when there is none', () => {
        expect(build()?.participants).toEqual({ manager: { system: 'erp', id: 'mgr-1' } });
        const fallback = build({ managerErpId: null, initiatorErpId: 'owner-1' });
        expect(fallback?.initiator).toEqual({ system: 'erp', id: 'owner-1' });
        expect(fallback).not.toHaveProperty('participants');
        expect(approvalBodyViolations(fallback)).toEqual([]);
    });

    it('builds its links from the configured public URL, never a fixed host', () => {
        const body = buildNonFulfilmentBody(facts, 2, {
            ...options,
            managerPublicUrl: 'https://sales.example.org',
        });
        expect(body?.documentUrl).toBe('https://sales.example.org/contracts/7');
        expect(body?.commitmentNonFulfilment.results[0].url).toBe(body?.documentUrl);
        expect(body?.documentVersion).toBe(2);
    });
});
