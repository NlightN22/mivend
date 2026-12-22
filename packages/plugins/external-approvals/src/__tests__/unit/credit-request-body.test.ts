import Ajv from 'ajv';
import { expectLinkKinds } from '../fixtures/link-kinds';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

import createSchema from '../fixtures/create-approval.schema.json';
import createdSchema from '../fixtures/created-response.schema.json';
import { bodyOptions, creditFacts } from '../fixtures/credit-facts';
import { bodyHash, canonicalJson } from '../../canonical-json';
import {
    buildCreditRequestBody,
    kopecksToDecimal,
    rublesToDecimal,
} from '../../credit-request-body';

const ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
const validateCreate = ajv.compile(createSchema);
const validateCreated = ajv.compile(createdSchema);

describe('amounts', () => {
    it('turns kopecks into an exact decimal', () => {
        expect(kopecksToDecimal(1234567)).toBe(12345.67);
        expect(kopecksToDecimal(10)).toBe(0.1);
        expect(kopecksToDecimal(29)).toBe(0.29);
    });

    it('sums debt without float noise', () => {
        expect(rublesToDecimal(0.1 + 0.2)).toBe(0.3);
        expect(rublesToDecimal(80_000 + 5_000.5)).toBe(85_000.5);
    });
});

describe('buildCreditRequestBody', () => {
    const body = buildCreditRequestBody(creditFacts, 2, bodyOptions);

    it('maps the facts to the contract fields', () => {
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'credit.limit-exceeded',
            documentId: creditFacts.orderUuid,
            documentVersion: 2,
            initiator: { system: 'erp', id: 'manager-erp-1' },
            participants: { manager: { system: 'erp', id: 'manager-erp-1' } },
            counterparty: { id: 'counterparty-erp-1', name: 'Customer 123 LLC' },
            documentUrl: 'https://manager.example.com/orders/ORD-100',
            credit: { limit: 100000, currentDebt: 85000.5, orderAmount: 12345.67, overdueDays: 12 },
        });
    });

    it('adds the prepayment reason with limit 0 only for a prepayment request', () => {
        expect(body.credit).not.toHaveProperty('reason');
        const prepayment = buildCreditRequestBody(
            { ...creditFacts, creditLimitRubles: 0, reason: 'prepayment' },
            1,
            bodyOptions,
        );
        expect(prepayment.credit).toMatchObject({ limit: 0, reason: 'prepayment' });
        expect(validateCreate(prepayment)).toBe(true);
        expect(bodyHash(prepayment)).not.toBe(bodyHash(body));
    });

    it('omits a documentUrl that is not https', () => {
        const plain = buildCreditRequestBody(creditFacts, 1, {
            ...bodyOptions,
            managerPublicUrl: 'http://manager.example.com',
        });
        expect(plain).not.toHaveProperty('documentUrl');
        expect(validateCreate(plain)).toBe(true);
    });

    it('is valid against the contract schema', () => {
        expect(validateCreate(body)).toBe(true);
    });

    it('is rejected by the schema without credit, manager or with a plain http url', () => {
        const noCredit = { ...body, credit: undefined };
        expect(validateCreate(noCredit)).toBe(false);
        expect(validateCreate({ ...body, participants: {} })).toBe(false);
        expect(validateCreate({ ...body, documentUrl: 'http://manager.example.com/o' })).toBe(
            false,
        );
    });
});

describe('created response contract', () => {
    it('accepts the documented states', () => {
        const id = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
        expect(validateCreated({ approvalId: id, state: 'in-progress' })).toBe(true);
        expect(validateCreated({ approvalId: id, state: 'not-required' })).toBe(true);
        expect(validateCreated({ approvalId: id, state: 'done' })).toBe(false);
    });
});

describe('canonical hash', () => {
    it('ignores key order and is stable', () => {
        expect(canonicalJson({ b: 1, a: { d: [2, 1], c: 3 } })).toBe(
            '{"a":{"c":3,"d":[2,1]},"b":1}',
        );
        expect(bodyHash({ a: 1, b: 2 })).toBe(bodyHash({ b: 2, a: 1 }));
        expect(bodyHash({ a: 1 })).not.toBe(bodyHash({ a: 2 }));
    });

    it('does not depend on the version, only on the facts', () => {
        const hashOf = (facts: typeof creditFacts): string =>
            bodyHash(buildCreditRequestBody(facts, 0, bodyOptions));
        expect(hashOf(creditFacts)).toBe(hashOf({ ...creditFacts }));
        expect(hashOf({ ...creditFacts, openUnconfirmedRubles: 1 })).not.toBe(hashOf(creditFacts));
    });
});

describe('Work 7.0.0 links (credit.limit-exceeded)', () => {
    it('names the counterparty and the document', () => {
        expectLinkKinds(buildCreditRequestBody(creditFacts, 1, bodyOptions), [
            'counterparty',
            'document',
        ]);
    });
});
