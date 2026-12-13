import { describe, expect, it } from 'vitest';

import {
    buildPartnerCreditBody,
    MAX_COUNTERPARTIES,
    type PartnerCreditFacts,
} from '../../partner-credit/partner-credit-body';

const facts: PartnerCreditFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000013',
    version: 1,
    partnerUuid: '0a1b2c3d-1d2a-4c3b-9e8f-6f1c2b9e4e5f',
    partnerNumber: '7',
    partnerName: 'Partner 7',
    currency: 'RUB',
    currentAmount: '5000.00',
    requestedAmount: '6000.00',
    currentTermDays: 60,
    requestedTermDays: 90,
    counterparties: [{ id: 'cp-1', name: 'Customer 1', poolLimit: 1000, termDays: 30 }],
    counterpartiesTotal: 1,
    justification: '  Growing  ',
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend' };

describe('buildPartnerCreditBody', () => {
    it('keys the document by the request uuid and names the initiator only', () => {
        const body = buildPartnerCreditBody(facts, options);
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'partner.credit-change',
            documentId: facts.requestUuid,
            documentNumber: '1000000013',
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
        });
        expect(body).not.toHaveProperty('participants');
        expect(body.partnerCreditChange).toMatchObject({
            partner: { id: facts.partnerUuid, number: '7', name: 'Partner 7' },
            currentLimit: 5000,
            requestedLimit: 6000,
            currentTermDays: 60,
            requestedTermDays: 90,
            justification: 'Growing',
        });
    });

    it('sends the current figure of a first request as 0', () => {
        const body = buildPartnerCreditBody(
            { ...facts, currentAmount: null, currentTermDays: null },
            options,
        );
        expect(body.partnerCreditChange).toMatchObject({ currentLimit: 0, currentTermDays: 0 });
    });

    it('bounds the counterparty list and the figures', () => {
        const many = Array.from({ length: MAX_COUNTERPARTIES + 5 }, (_, i) => ({
            id: `cp-${i}`,
            name: '',
            poolLimit: -1,
            termDays: 99_999,
        }));
        const body = buildPartnerCreditBody(
            { ...facts, counterparties: many, counterpartiesTotal: many.length },
            options,
        );
        expect(body.partnerCreditChange.counterparties).toHaveLength(MAX_COUNTERPARTIES);
        expect(body.partnerCreditChange.counterparties[0]).toMatchObject({
            name: 'cp-0',
            poolLimit: 0,
            termDays: 36_500,
        });
        expect(body.partnerCreditChange.counterpartiesTotal).toBe(MAX_COUNTERPARTIES + 5);
    });
});
