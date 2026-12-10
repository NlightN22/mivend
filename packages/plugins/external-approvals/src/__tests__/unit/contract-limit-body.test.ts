import { describe, expect, it } from 'vitest';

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
