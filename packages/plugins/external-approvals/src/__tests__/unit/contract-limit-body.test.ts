import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    buildContractLimitBody,
    type ContractLimitFacts,
} from '../../contract-limit/contract-limit-body';
import { CreditQualityService } from '../../contract-limit/credit-quality.service';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: ContractLimitFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000012',
    version: 1,
    counterpartyId: 41,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'Customer 1',
    currency: 'RUB',
    lines: [
        {
            level: 'counterparty',
            subjectId: 'cp-1',
            name: 'Customer 1',
            currentLimit: 1500,
            requestedLimit: 1800,
            currentDebtDays: 30,
            requestedDebtDays: 30,
        },
        {
            level: 'contract',
            subjectId: 'ct-2',
            name: 'Second',
            currentLimit: 500,
            requestedLimit: 800,
            currentDebtDays: 14,
            requestedDebtDays: 14,
        },
    ],
    quality: {
        currentDebt: 10,
        overdueAmount: 0,
        overdueCount: 0,
        oldestOverdueDays: 0,
        turnover12m: 5000,
        averageCheck: 100,
        onTimePaymentShare: null,
        averagePaymentDelayDays: null,
    },
    justification: '  Growing  ',
    initiatorErpId: 'staff-1',
    managerErpId: 'manager-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('buildContractLimitBody', () => {
    it('matches the agreed shape and the contract schema', () => {
        const body = buildContractLimitBody(facts, options);
        expect(body).toMatchObject({
            approvalType: 'contract.credit-change',
            documentId: facts.requestUuid,
            documentVersion: 1,
            currency: 'RUB',
            documentUrl: 'https://manager.example.com/customers/41',
            participants: { manager: { system: 'erp', id: 'manager-1' } },
            contractCreditChange: {
                customer: { id: 'cp-1', name: 'Customer 1' },
                justification: 'Growing',
            },
        });
        expect(body.contractCreditChange.creditQuality.onTimePaymentShare).toBeNull();
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('links the customer and each line to its manager portal page', () => {
        const [head, line] = facts.lines;
        const body = buildContractLimitBody(
            { ...facts, lines: [head, { ...line, contractId: 7 }] },
            options,
        );
        const base = 'https://manager.example.com';
        expect(body.contractCreditChange.customer.url).toBe(`${base}/customers/41`);
        expect(body.contractCreditChange.limitChanges.map(l => l.url)).toEqual([
            `${base}/customers/41`,
            `${base}/contracts/7`,
        ]);
        expect(body.contractCreditChange.limitChanges[1]).not.toHaveProperty('contractId');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('is refused by the contract for a repeated subject, no contract line or no change', () => {
        const [head, line] = facts.lines;
        const repeated = buildContractLimitBody({ ...facts, lines: [head, line, line] }, options);
        expect(approvalBodyViolations(repeated).join(' ')).toMatch(/repeats a subject/);
        const unchanged = buildContractLimitBody(
            {
                ...facts,
                lines: [
                    { ...head, requestedLimit: 1500 },
                    { ...line, requestedLimit: 500 },
                ],
            },
            options,
        );
        expect(approvalBodyViolations(unchanged).join(' ')).toMatch(/changes nothing/);
    });
});

describe('contract.credit-change against the published Work schema', () => {
    const [head, line] = facts.lines;
    const violations = (over: Record<string, unknown>): string =>
        approvalBodyViolations({ ...buildContractLimitBody(facts, options), ...over }).join(' ');

    it('allows the same id on two levels and omitted payment discipline figures', () => {
        const body = buildContractLimitBody(
            { ...facts, lines: [head, { ...line, subjectId: head.subjectId }] },
            options,
        );
        const { onTimePaymentShare, averagePaymentDelayDays, ...quality } =
            body.contractCreditChange.creditQuality;
        expect([onTimePaymentShare, averagePaymentDelayDays]).toEqual([null, null]);
        const trimmed = {
            ...body,
            contractCreditChange: { ...body.contractCreditChange, creditQuality: quality },
        };
        expect(approvalBodyViolations(trimmed)).toEqual([]);
    });

    it('refuses a blank justification, a null required quality figure and more than 100 lines', () => {
        const body = buildContractLimitBody(facts, options);
        const change = body.contractCreditChange;
        const withChange = (patch: Record<string, unknown>): string =>
            violations({ contractCreditChange: { ...change, ...patch } });
        expect(withChange({ justification: '   ' })).not.toBe('');
        expect(
            withChange({ creditQuality: { ...change.creditQuality, averageCheck: null } }),
        ).not.toBe('');
        const [first, second] = change.limitChanges;
        const many = Array.from({ length: 99 }, (_, i) => ({ ...second, subjectId: `c${i}` }));
        expect(withChange({ limitChanges: [first, ...many] })).toBe('');
        expect(
            withChange({ limitChanges: [first, ...many, { ...second, subjectId: 'extra' }] }),
        ).not.toBe('');
    });

    it('refuses a line without its page link', () => {
        const change = buildContractLimitBody(facts, options).contractCreditChange;
        const [first, second] = change.limitChanges;
        const { url, ...bare } = second;
        expect(url).toBeDefined();
        expect(
            violations({ contractCreditChange: { ...change, limitChanges: [first, bare] } }),
        ).toMatch(/url/);
    });

    it('refuses days above 36500 and a missing currency', () => {
        const body = buildContractLimitBody(facts, options);
        const bad = {
            ...body.contractCreditChange,
            limitChanges: [facts.lines[0], { ...facts.lines[1], requestedDebtDays: 36501 }],
        };
        expect(violations({ contractCreditChange: bad })).not.toBe('');
        expect(violations({ currency: undefined })).not.toBe('');
    });
});

describe('CreditQualityService', () => {
    it('builds the figures from existing metrics and leaves discipline figures null', async () => {
        const service = new CreditQualityService(
            {
                metrics: async () => ({
                    currency: 'RUB',
                    balances: [{ currency: 'RUB', amountMinor: -500 }],
                    salesLast12MonthsMinor: 123_400,
                    averageCheckMinor: null,
                }),
            } as never,
            {
                pictureFor: async () => ({ days: 9, amountKopecks: 20_000, documents: null }),
            } as never,
            { overdueDocuments: async () => [{ currency: 'RUB' }, { currency: 'USD' }] } as never,
        );
        expect(await service.forCounterparty({} as never, 1, 'RUB')).toEqual({
            currentDebt: 0,
            overdueAmount: 200,
            overdueCount: 1,
            oldestOverdueDays: 9,
            turnover12m: 1234,
            averageCheck: 0,
            onTimePaymentShare: null,
            averagePaymentDelayDays: null,
        });
    });
});

describe('Work 7.0.0 links (contract.credit-change)', () => {
    it('names the counterparty, the contract and the document', () => {
        expectLinkKinds(
            buildContractLimitBody(
                { ...facts, lines: facts.lines.map(l => ({ ...l, contractId: 17 })) },
                options,
            ),
            ['counterparty', 'contract', 'document'],
        );
    });

    it('sends no contract link when only the counterparty level changes (optional in Work 7.0.0)', () => {
        const only = facts.lines.filter(l => l.level === 'counterparty');
        expect(only.length).toBeGreaterThan(0);
        expectLinkKinds(buildContractLimitBody({ ...facts, lines: only }, options), [
            'counterparty',
            'document',
        ]);
    });
});
