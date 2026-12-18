import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { CreditLimitCheckService } from '@mivend/plugin-counterparty';
import { ShortReservationRepricer } from '@mivend/plugin-reservation';

import { CreditLimitCheckRegistrar } from '../../credit-limit-check.registrar';
import { DeferredCreditAssessmentService } from '../../deferred-credit-assessment.service';

const ctx = {} as RequestContext;

describe('reprice after a short reservation and the credit limit (#514)', () => {
    it('reprice takes the order over the credit limit: the on-edit recheck finds it', async () => {
        const order = {
            id: 1,
            code: 'ORD-1',
            totalWithTax: 90_000,
            customer: { id: 7 },
            customFields: { branchId: 'b-1' },
        };
        const assessment = new DeferredCreditAssessmentService(
            {
                getForCustomer: async () => ({
                    id: 3,
                    creditLimit: 950,
                    creditBalance: 0,
                    paymentDelayDays: 14,
                }),
            } as never,
            new CreditLimitCheckService(null as never, null as never),
            { sumUnconfirmedRubles: async () => 0 } as never,
            { resolveEffective: async () => null } as never,
            {} as never,
            { resolve: async () => ({ enabled: true, consequence: 'warn' }) } as never,
            { forOrder: async () => order.totalWithTax } as never,
            { daysFor: async () => 0 } as never,
        );
        let evaluate: (stage: string) => Promise<unknown[]> = async () => [];
        new CreditLimitCheckRegistrar(
            {
                registerCheck: (provider: {
                    stages: string[];
                    evaluate: (s: object, c: object) => Promise<unknown[]>;
                }) => {
                    evaluate = async stage =>
                        provider.stages.includes(stage)
                            ? provider.evaluate({ orderId: '1' }, { ctx })
                            : [];
                },
            } as never,
            { getRepository: () => ({ findOne: async () => order }) } as never,
            assessment,
        ).onModuleInit();
        const findings: unknown[] = [];
        const repricer = new ShortReservationRepricer(
            { getRepository: () => ({ find: async () => [] }) } as never,
            {
                findOne: async () => order,
                applyPriceAdjustments: async () => {
                    order.totalWithTax = 100_000;
                    return order;
                },
            } as never,
            { createHistoryEntryForOrder: vi.fn() } as never,
            { publish: vi.fn() } as never,
            { get: () => ({ submissionState: async () => 'none' }) } as never,
            {
                run: async (_ctx: unknown, _id: string, stage: string) => {
                    findings.push(...(await evaluate(stage)));
                },
            } as never,
        );
        expect(await evaluate('on-edit')).toEqual([]);

        await repricer.reprice(ctx, 1);

        expect(findings).toEqual([
            expect.objectContaining({ messageKey: 'credit.limit.exceeded' }),
        ]);
    });
});
