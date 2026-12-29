import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreditLimitCheckService } from '@mivend/plugin-counterparty';
import type { Order, RequestContext } from '@vendure/core';

import { DeferredCreditAssessmentService } from '../../deferred-credit-assessment.service';
import { decidePlacement } from '../../placement-policy';

const getForCustomer = vi.fn();
const daysFor = vi.fn();
const resolvePolicy = vi.fn();
const service = new DeferredCreditAssessmentService(
    { getForCustomer } as never,
    new CreditLimitCheckService(null as never, null as never),
    { sumUnconfirmedRubles: async () => 0 } as never,
    { resolveEffective: async () => null } as never,
    { getPreferredForCustomer: async () => null } as never,
    { resolve: resolvePolicy } as never,
    { forOrder: async (_c: unknown, o: Order) => o.totalWithTax } as never,
    { daysFor } as never,
    { limitFor: async () => null } as never,
);
const order = { id: 9, customFields: {}, totalWithTax: 10_000, customer: { id: 7 } } as never;
const ctx = {} as RequestContext;
const buyer = { id: 3, creditLimit: 100_000, creditBalance: 0, paymentDelayDays: 14 };

beforeEach(() => {
    getForCustomer.mockReset();
    getForCustomer.mockResolvedValue(buyer);
    daysFor.mockReset();
    daysFor.mockResolvedValue(0);
    resolvePolicy.mockReset();
    resolvePolicy.mockResolvedValue({ enabled: true, consequence: 'hold' });
});

describe('assess: the term control', () => {
    it('flags overdue debt of a limit-controlled buyer that is within the limit', async () => {
        daysFor.mockResolvedValue(1);
        expect(await service.assess(ctx, order)).toMatchObject({
            exceeded: false,
            overdue: true,
            overdueDays: 1,
        });
    });

    it('does not flag a buyer with no overdue debt', async () => {
        expect(await service.assess(ctx, order)).toMatchObject({ overdue: false, overdueDays: 0 });
    });

    it.each([
        ['no limit', { ...buyer, creditLimit: 0 }],
        ['no payment delay', { ...buyer, paymentDelayDays: 0 }],
    ])('leaves a prepayment buyer (%s) alone and never reads the overdue', async (_name, cp) => {
        getForCustomer.mockResolvedValue(cp);
        daysFor.mockResolvedValue(30);
        expect(await service.assess(ctx, order)).toMatchObject({ overdue: false, overdueDays: 0 });
        expect(daysFor).not.toHaveBeenCalled();
    });

    it('is off when the credit.limit policy is disabled', async () => {
        resolvePolicy.mockResolvedValue({ enabled: false, consequence: 'info' });
        daysFor.mockResolvedValue(30);
        expect((await service.assess(ctx, order))?.overdue).toBe(false);
    });
});

describe('decidePlacement: the term control', () => {
    const base = { form: 'bank-transfer' as const, limitControlled: true, exceeded: false };

    it('sends an overdue order within the limit to the manager route without the excess flag', () => {
        expect(decidePlacement({ ...base, overdue: true })).toMatchObject({
            route: 'manager-confirmation',
            creditLimitExceeded: false,
            creditOverdue: true,
        });
    });

    it('marks both controls when the limit is exceeded and the debt is overdue', () => {
        expect(decidePlacement({ ...base, exceeded: true, overdue: true })).toMatchObject({
            route: 'manager-confirmation',
            creditLimitExceeded: true,
            creditOverdue: true,
        });
    });

    it('goes to the ERP with neither', () => {
        expect(decidePlacement(base)).toMatchObject({
            route: 'erp-now',
            creditOverdue: false,
        });
    });

    it('never holds a card order nor a prepayment buyer for overdue', () => {
        expect(decidePlacement({ ...base, form: 'card', overdue: true })).toMatchObject({
            route: 'after-payment',
            creditOverdue: false,
        });
        expect(decidePlacement({ ...base, limitControlled: false, overdue: true })).toMatchObject({
            route: 'erp-now',
            creditOverdue: false,
            prepayment: true,
        });
    });
});
