import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApprovalsClient } from '../../approvals.client';
import { bodyHash } from '../../canonical-json';
import type { CreditApprovalBody } from '../../types';
import { buildCreditRequestBody } from '../../credit-request-body';
import { buildCreditTermBody } from '../../credit-term/credit-term-body';
import type { CreditTermFacts } from '../../credit-term/credit-term-body';
import { buildDiscountRequestBody } from '../../discount-request-body';
import { buildFloorRequestBody } from '../../floor-request-body';
import { buildGrantRequestBody } from '../../grant/grant-request-body';
import type { GrantFacts } from '../../grant/grant-request-body';
import { buildPlanRequestBody } from '../../plan/plan-request-body';
import type { PartFacts } from '../../plan/plan-request-body';
import {
    actionTaskViolations,
    approvalBodyViolations,
} from '../../request-contract/request-contract';
import { buildTerritoryTaskBody, toTaskItems } from '../../territory-task/territory-task-body';
import { buildTransferRequestBody } from '../../transfer/transfer-request-body';
import type { TransferFacts } from '../../transfer/transfer-request-body';
import { bodyOptions, creditFacts } from '../fixtures/credit-facts';
import { discountFacts } from '../fixtures/discount-facts';
import { floorFacts } from '../fixtures/floor-facts';

const NOW = new Date('2026-12-02T10:00:00Z');
const huge = 'x'.repeat(10_000);
const opts = { ...bodyOptions, managerPublicUrl: 'https://manager.example.com' };
const withCustomer = { counterpartyId: 42 };

const termFacts: CreditTermFacts = {
    requestUuid: 'u-1',
    number: '0000001',
    version: 1,
    counterpartyId: 7,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'Customer 1',
    currency: 'RUB',
    currentTermDays: 10,
    requestedExtraDays: 5,
    overdueDays: 0,
    amount: 100,
    justification: 'Because',
    initiatorErpId: 'staff-1',
    managerErpId: 'm-1',
};
const grantFacts: GrantFacts = {
    grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    ruleErpId: 'rule-1',
    percent: 7,
    validTo: '2026-12-31',
    counterparties: [{ id: 1, erpId: 'cp-1', name: 'Customer 1' }],
    justification: 'Held steady',
    supersedesDiscountRuleId: null,
    initiatorErpId: 'staff-1',
};
const partFacts: PartFacts = {
    partId: 1,
    partUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    partRevision: 1,
    partNumber: 'PLAN-2026-01',
    partKind: 'manager',
    versionId: 1,
    planId: 5,
    periodStart: '2026-01-01',
    periodEnd: '2026-03-31',
    basis: 'orders',
    justification: null,
    departmentErpId: 'dep-1',
    departmentName: 'Department 1',
    subjectName: 'Manager 1',
    submitterErpId: 'staff-1',
    currency: 'RUB',
    metric: 'turnover',
    factSource: 'turnover',
    unit: 'money',
    amountMinor: 123456,
};
const transferFacts: TransferFacts = {
    transferId: 1,
    transferUuid: 't-1',
    version: 1,
    number: '0010000099',
    fromTerritory: { uuid: 'ter-a', name: 'Territory A' },
    toTerritory: { uuid: 'ter-b', name: 'Territory B' },
    counterparties: [{ erpId: 'cp-1', name: 'Customer 1', counterpartyId: 11 }],
    reason: 'Rebalancing',
    effectiveDate: '2026-12-10',
    initiatorErpId: 'staff-1',
    receivingHeadErpId: 'head-1',
    territoryId: 3,
};
const taskInput = {
    sourceId: 'mivend',
    managerPublicUrl: 'https://manager.example.com',
    subject: { kind: 'assignee' as const, id: 'staff-1' },
    departmentName: null,
    episode: 1,
    revision: 1,
    items: [
        {
            counterpartyId: 'cp-1',
            counterpartyName: 'Customer 1',
            channelId: 'ch-1',
            channelName: 'Channel 1',
            daysWithoutTerritory: 3,
            partnerUuid: '4f1b2c3d-1111-4222-8333-444455556666',
            partnerNumber: '9000001',
            partnerName: 'Customer 1',
            counterpartiesCount: 2,
        },
    ],
};

const credit = (over: object): CreditApprovalBody =>
    buildCreditRequestBody({ ...creditFacts, ...withCustomer, ...over }, 1, opts);
const floor = (over: object): unknown =>
    buildFloorRequestBody({ ...floorFacts, ...withCustomer, ...over }, 1, opts);
const discount = (over: object): unknown =>
    buildDiscountRequestBody({ ...discountFacts, ...over }, 1, opts);
const term = (over: object): unknown => buildCreditTermBody({ ...termFacts, ...over }, opts);
const grant = (over: object): unknown => buildGrantRequestBody({ ...grantFacts, ...over }, opts);
const plan = (over: object): unknown => buildPlanRequestBody({ ...partFacts, ...over }, opts);
const transfer = (over: object): unknown =>
    buildTransferRequestBody({ ...transferFacts, ...over }, opts);
const line = floorFacts.lines[0];

// Each row builds a body from edge facts; "ok" rows must satisfy the table, the others must be flagged with the named part.
const cases: Array<[string, () => unknown, string | null]> = [
    ['credit: valid', () => credit({}), null],
    [
        'grant: missed-commitment note on a maximal justification',
        () => grant({ justification: 'x'.repeat(5000), commitmentMissAction: 'do_not_renew' }),
        null,
    ],
    [
        'credit: negative debt and limit',
        () => credit({ creditBalanceRubles: -5, creditLimitRubles: -1 }),
        'limit',
    ],
    ['credit: zero limit without prepayment', () => credit({ creditLimitRubles: 0 }), 'limit'],
    [
        'credit: zero limit prepayment',
        () => credit({ creditLimitRubles: 0, reason: 'prepayment' }),
        null,
    ],
    ['credit: zero order amount', () => credit({ orderTotalKopecks: 0 }), null],
    ['credit: overdue days out of range', () => credit({ overdueDays: 99_999 }), null],
    [
        'credit: huge counterparty name and id',
        () => credit({ counterpartyName: huge, counterpartyErpId: huge }),
        null,
    ],
    ['credit: huge amount', () => credit({ orderTotalKopecks: 1e20 }), null],
    ['credit: lowercase currency', () => credit({ currency: 'rub' }), 'currency'],
    ['credit: NaN amount', () => credit({ creditBalanceRubles: Number.NaN }), 'currentDebt'],
    ['credit: blank manager', () => credit({ managerErpId: ' ' }), 'manager'],
    ['credit: blank order code has no number', () => credit({ orderCode: ' ' }), 'documentNumber'],
    [
        'credit: blank counterparty name falls back to the id',
        () => credit({ counterpartyName: ' ' }),
        null,
    ],
    [
        'credit: nothing overdue still sends the amount',
        () => credit({ overdueDays: 0, overdueAmountKopecks: undefined }),
        null,
    ],
    ['floor: valid', () => floor({}), null],
    ['floor: zero price line', () => floor({ lines: [{ ...line, unitPrice: 0 }] }), 'price'],
    ['floor: zero quantity line', () => floor({ lines: [{ ...line, quantity: 0 }] }), 'quantity'],
    [
        'floor: empty product name',
        () => floor({ lines: [{ ...line, productName: '' }] }),
        'productName',
    ],
    ['floor: no lines', () => floor({ lines: [] }), 'lines'],
    ['floor: 501 lines', () => floor({ lines: Array.from({ length: 501 }, () => line) }), 'lines'],
    ['floor: zero floor price', () => floor({ lines: [{ ...line, floorPrice: 0 }] }), 'floorPrice'],
    ['floor: no-floor line', () => floor({ lines: [{ ...line, floorPrice: null }] }), null],
    ['floor: blank product id', () => floor({ lines: [{ ...line, productId: '' }] }), 'productId'],
    ['discount: valid', () => discount({}), null],
    ['discount: no lines', () => discount({ lines: [] }), 'discountLines'],
    [
        'discount: zero reference price',
        () => discount({ lines: [{ lineId: '1', productErpId: 'p', reference: 0, effective: 0 }] }),
        'referencePrice',
    ],
    [
        'discount: negative effective price',
        () =>
            discount({
                lines: [{ lineId: '1', productErpId: 'p', reference: 100, effective: -50 }],
            }),
        null,
    ],
    [
        'discount: effective above reference',
        () =>
            discount({
                lines: [{ lineId: '1', productErpId: 'p', reference: 100, effective: 200 }],
            }),
        'percent',
    ],
    [
        'discount: no real discount',
        () =>
            discount({
                lines: [{ lineId: '1', productErpId: 'p', reference: 100, effective: 100 }],
            }),
        'percent',
    ],
    [
        'discount: repeated line id',
        () =>
            discount({
                lines: [
                    { lineId: '1', productErpId: 'p', reference: 100, effective: 90 },
                    { lineId: '1', productErpId: 'q', reference: 100, effective: 90 },
                ],
            }),
        'lineId',
    ],
    ['discount: without counterparty', () => discount({ counterparty: null }), null],
    ['term: valid', () => term({}), null],
    [
        'term: zero extension',
        () => term({ requestedExtraDays: 0, currentTermDays: 0 }),
        'requestedTermDays',
    ],
    [
        'term: extension past the cap',
        () => term({ currentTermDays: 36_500, requestedExtraDays: 5 }),
        'requestedTermDays',
    ],
    ['term: negative overdue and amount', () => term({ overdueDays: -1, amount: -10 }), null],
    [
        'term: empty justification and name',
        () => term({ justification: '  ', counterpartyName: '' }),
        null,
    ],
    ['term: huge justification', () => term({ justification: huge }), null],
    ['grant: valid', () => grant({}), null],
    ['grant: empty justification', () => grant({ justification: ' ' }), 'justification'],
    ['grant: company-wide, no list', () => grant({ counterparties: [] }), null],
    [
        'grant: company-wide with a list',
        () => {
            const body = grant({}) as { discountGrant: Record<string, unknown> };
            body.discountGrant.scope = 'all-customers';
            return body;
        },
        'discountGrant',
    ],
    [
        'grant: customers without a list',
        () => {
            const body = grant({ counterparties: [] }) as {
                discountGrant: Record<string, unknown>;
            };
            delete body.discountGrant.scope;
            body.discountGrant.counterparties = [];
            return body;
        },
        'counterparties',
    ],
    [
        'grant: 501 counterparties',
        () =>
            grant({
                counterparties: Array.from({ length: 501 }, (_, i) => ({
                    erpId: `c${i}`,
                    name: 'n',
                })),
            }),
        'counterparties',
    ],
    [
        'grant: empty name and huge name',
        () =>
            grant({
                counterparties: [
                    { erpId: 'a', name: '' },
                    { erpId: 'b', name: huge },
                ],
            }),
        null,
    ],
    ['grant: past validTo', () => grant({ validTo: '2026-11-01' }), 'validTo'],
    ['grant: zero percent', () => grant({ percent: 0 }), 'percent'],
    ['grant: percent above 100', () => grant({ percent: 101 }), 'percent'],
    ['grant: non numeric number', () => grant({ number: 'G-1' }), 'number'],
    ['grant: huge justification', () => grant({ justification: huge }), null],
    [
        'grant: supersedes itself',
        () => grant({ supersedesDiscountRuleId: 'rule-1' }),
        'supersedesDiscountRuleId',
    ],
    ['plan: valid', () => plan({}), null],
    [
        'plan: no department or subject name',
        () => plan({ departmentName: null, subjectName: null }),
        null,
    ],
    [
        'plan: huge names and justification',
        () => plan({ departmentName: huge, subjectName: huge, justification: huge }),
        null,
    ],
    ['plan: unknown scope kind', () => plan({ partKind: 'team' }), 'kind'],
    ['plan: negative turnover', () => plan({ amountMinor: -100 }), 'turnover'],
    [
        'plan: period reversed',
        () => plan({ periodStart: '2026-04-01', periodEnd: '2026-01-01' }),
        'period',
    ],
    ['plan: bad number', () => plan({ partNumber: 'x' }), 'number'],
    ['transfer: valid', () => transfer({}), null],
    [
        'transfer: count differs from the list',
        () => {
            const body = transfer({}) as { territoryTransfer: { counterpartiesCount: number } };
            body.territoryTransfer.counterpartiesCount += 1;
            return body;
        },
        'counterpartiesCount',
    ],
    ['transfer: empty reason', () => transfer({ reason: '' }), 'reason'],
    ['transfer: huge reason', () => transfer({ reason: huge }), null],
    ['transfer: no counterparties', () => transfer({ counterparties: [] }), 'counterparties'],
    [
        'transfer: same territory',
        () => transfer({ toTerritory: transferFacts.fromTerritory }),
        'itself',
    ],
    [
        'transfer: empty names',
        () =>
            transfer({
                fromTerritory: { uuid: 'a', name: '' },
                counterparties: [{ erpId: 'c', name: '  ', counterpartyId: 12 }],
            }),
        null,
    ],
    ['transfer: long number', () => transfer({ number: huge }), null],
];

describe('every request body satisfies the approvals contract table', () => {
    it.each(cases)('%s', (_name, build, flagged) => {
        const violations = approvalBodyViolations(build(), NOW);
        if (flagged === null) expect(violations).toEqual([]);
        else expect(violations.join(' | ')).toContain(flagged);
    });

    it('tracks the optional fields: number and customer link', () => {
        expect(credit({})).toMatchObject({
            documentNumber: 'ORD-100',
            counterparty: { url: 'https://manager.example.com/customers/42' },
        });
        expect(credit({ counterpartyId: undefined }).counterparty).not.toHaveProperty('url');
        expect(
            buildCreditRequestBody(creditFacts, 1, {
                sourceId: 'mivend',
                managerPublicUrl: 'http://manager.example.com',
            }),
        ).not.toHaveProperty('documentUrl');
        expect(credit({ orderCode: 'x'.repeat(101) }).documentNumber).toHaveLength(100);
        expect(grant({})).toMatchObject({ documentNumber: '0010000012' });
        expect(plan({})).toMatchObject({ documentNumber: 'PLAN-2026-01' });
    });

    it('drops a link over 1000 characters', () => {
        const body = credit({ orderCode: 'x'.repeat(2000) });
        expect(body).not.toHaveProperty('documentUrl');
        expect(approvalBodyViolations(body, NOW)).toEqual([]);
    });

    it('rejects a part that does not belong to the type and an unknown field', () => {
        const body = { ...(credit({}) as object), lines: [] };
        expect(approvalBodyViolations(body, NOW).join()).toContain('not allowed');
        expect(
            approvalBodyViolations({ ...(credit({}) as object), extra: 1 }, NOW).join(),
        ).toContain('extra');
    });
});

describe('action task body', () => {
    const feed = {
        partnerId: 7,
        partnerUuid: '4f1b2c3d-1111-4222-8333-444455556666',
        partnerNumber: '9000001',
        partnerName: 'Partner 1',
        counterpartiesCount: 2,
        channelUuid: 'ch-1',
        channelName: 'Channel 1',
        daysWithout: 3,
    };
    const task = (over: object, items: Array<typeof feed> = [feed]): unknown =>
        buildTerritoryTaskBody({
            ...taskInput,
            ...over,
            items: toTaskItems(items, taskInput.managerPublicUrl),
        });

    it.each([
        ['valid', () => task({}), null],
        [
            'department subject without a name',
            () => task({ subject: { kind: 'department', id: 'dep-1' } }),
            null,
        ],
        [
            'empty names fall back to ids',
            () => task({}, [{ ...feed, partnerName: '', channelName: ' ' }]),
            null,
        ],
        ['negative days', () => task({}, [{ ...feed, daysWithout: -4 }]), null],
        [
            'a zero counterparties count is omitted',
            () => task({}, [{ ...feed, counterpartiesCount: 0 }]),
            null,
        ],
        [
            'a huge counterparties count is capped',
            () => task({}, [{ ...feed, counterpartiesCount: 5_000_000 }]),
            null,
        ],
        [
            'a zero counterparties count sent on the wire',
            () => ({
                ...(task({}) as { items: object[] }),
                items: [{ ...(task({}) as { items: object[] }).items[0], counterpartiesCount: 0 }],
            }),
            'counterpartiesCount',
        ],
        ['no items closes the task', () => task({}, []), null],
        [
            'huge names',
            () =>
                task({}, [{ ...feed, partnerName: huge, partnerNumber: huge, channelName: huge }]),
            null,
        ],
        [
            '501 feed items are cut to 500',
            () =>
                task(
                    {},
                    Array.from({ length: 501 }, () => feed),
                ),
            null,
        ],
        [
            'blank business key subject',
            () => task({ subject: { kind: 'assignee', id: '' } }),
            'assignee',
        ],
    ] as Array<[string, () => unknown, string | null]>)('%s', (_n, build, flagged) => {
        const violations = actionTaskViolations(build());
        if (flagged === null) expect(violations).toEqual([]);
        else expect(violations.join(' | ')).toContain(flagged);
    });
});

describe('body hash ignores the fields added later', () => {
    it('adds no new version for an identical request', () => {
        const body = credit({});
        const bare: Record<string, unknown> = { ...body, counterparty: { ...body.counterparty } };
        delete bare.documentNumber;
        delete (bare.counterparty as Record<string, unknown>).url;
        expect(bodyHash(body)).toBe(bodyHash(bare));
        expect(bodyHash({ ...body, documentUrl: 'https://manager.example.com/other' })).not.toBe(
            bodyHash(body),
        );
    });
});

describe('ApprovalsClient never sends a body that breaks the contract', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('answers a 400 with the reasons and makes no HTTP call', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const client = new ApprovalsClient({
            instanceType: 'central',
            baseUrl: 'https://approvals.example.com',
            apiKey: 'k',
        });
        const response = await client.createApproval(
            floor({ lines: [{ ...line, unitPrice: 0 }] }),
            'key',
        );
        expect(response.status).toBe(400);
        expect(JSON.stringify(response.body)).toContain('request body breaks the contract');
        const task = await client.createActionTask(task0(), 'key');
        expect(task.status).toBe(400);
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});

function task0(): unknown {
    return {
        ...(buildTerritoryTaskBody(taskInput) as object),
        items: Array.from({ length: 501 }, () => taskInput.items[0]),
    };
}

describe('discount.grant benefit fields (contract 6.25.0)', () => {
    const fixedPrice = { amount: 100, currency: 'RUB' };
    const withBenefit = (change: object): unknown => {
        const body = grant({}) as { discountGrant: object };
        return { ...body, discountGrant: { ...body.discountGrant, ...change } };
    };

    it.each([
        ['markup', { benefitKind: 'markup', percent: -5 }],
        ['fixed price above the list', { benefitKind: 'fixed-price', percent: -5, fixedPrice }],
        ['fixed price below the list', { benefitKind: 'fixed-price', percent: 5, fixedPrice }],
        ['consequence', { benefitKind: 'final-discount', unmetConsequence: 'recalculate' }],
        ['nulls', { benefitKind: null, fixedPrice: null, unmetConsequence: null }],
    ])('accepts %s', (_name, change) => {
        expect(approvalBodyViolations(withBenefit(change), NOW)).toEqual([]);
    });

    it.each([
        ['a positive markup', { benefitKind: 'markup', percent: 5 }, 'percent'],
        ['a negative discount', { percent: -5 }, 'percent'],
        ['a fixed price kind without a price', { benefitKind: 'fixed-price' }, 'fixedPrice'],
        ['a price for another kind', { fixedPrice }, 'fixedPrice'],
        ['an unknown consequence', { unmetConsequence: 'penalty' }, 'unmetConsequence'],
    ])('reports %s', (_name, change, expected) => {
        expect(approvalBodyViolations(withBenefit(change), NOW).join(';')).toContain(expected);
    });
});
