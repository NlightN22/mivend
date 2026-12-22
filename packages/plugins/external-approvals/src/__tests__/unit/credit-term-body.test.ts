import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    CREDIT_TERM_APPROVAL_TYPE,
    buildCreditTermBody,
    type CreditTermFacts,
} from '../../credit-term/credit-term-body';

const facts: CreditTermFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000012',
    version: 1,
    counterpartyId: 41,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'Customer 1',
    currency: 'RUB',
    currentTermDays: 14,
    requestedExtraDays: 10,
    overdueDays: 3,
    amount: 5000,
    justification: '  A large order  ',
    initiatorErpId: 'staff-1',
    managerErpId: 'manager-1',
};
const options = { sourceId: 'mivend' };

describe('buildCreditTermBody', () => {
    it('carries the agreed fields under a fresh uuid document id', () => {
        const body = buildCreditTermBody(facts, options);
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: CREDIT_TERM_APPROVAL_TYPE,
            documentId: facts.requestUuid,
            documentNumber: '1000000012',
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
            participants: { manager: { system: 'erp', id: 'manager-1' } },
            creditTermExtension: {
                customer: { id: 'cp-1', name: 'Customer 1' },
                currentTermDays: 14,
                requestedTermDays: 24,
                overdueDays: 3,
                amount: 5000,
                justification: 'A large order',
            },
        });
    });

    it('requests a term strictly above the current one', () => {
        const { creditTermExtension } = buildCreditTermBody(facts, options);
        expect(creditTermExtension.requestedTermDays).toBeGreaterThan(
            creditTermExtension.currentTermDays,
        );
    });

    it('sends no manager when the counterparty has none, and no empty justification', () => {
        const body = buildCreditTermBody(
            { ...facts, managerErpId: null, justification: ' ' },
            options,
        );
        expect(body).not.toHaveProperty('participants');
        expect(body.creditTermExtension).not.toHaveProperty('justification');
    });

    it('clips the name and the justification to the contract limits', () => {
        const { creditTermExtension } = buildCreditTermBody(
            { ...facts, counterpartyName: 'n'.repeat(300), justification: 'j'.repeat(5000) },
            options,
        );
        expect(creditTermExtension.customer.name).toHaveLength(200);
        expect(creditTermExtension.justification).toHaveLength(4000);
    });

    it('sends a document link only for an https base', () => {
        const https = buildCreditTermBody(facts, {
            ...options,
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(https.documentUrl).toBe('https://manager.example.com/customers/41');
        const http = buildCreditTermBody(facts, {
            ...options,
            managerPublicUrl: 'http://manager.example.com',
        });
        expect(http).not.toHaveProperty('documentUrl');
    });
});

describe('Work 7.0.0 links (credit.term-extension)', () => {
    it('names the counterparty and the document', () => {
        const body = buildCreditTermBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expectLinkKinds(body, ['counterparty', 'document']);
    });
});
