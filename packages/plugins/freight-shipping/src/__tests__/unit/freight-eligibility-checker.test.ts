import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Injector, Order, RequestContext } from '@vendure/core';

import { freightEligibilityChecker } from '../../freight-eligibility-checker';

const getForCustomer = vi.fn();
const injector = { get: () => ({ getForCustomer }) } as unknown as Injector;
const check = (order: Partial<Order>): Promise<boolean> =>
    freightEligibilityChecker.check({} as RequestContext, order as Order, [], {} as never);

beforeEach(() => {
    getForCustomer.mockReset();
    void freightEligibilityChecker.init?.(injector);
});

describe('freightEligibilityChecker', () => {
    it('is eligible for any counterparty buyer, with or without a trading point', async () => {
        getForCustomer.mockResolvedValue({ id: '7' });
        expect(await check({ customer: { id: 1 } } as Partial<Order>)).toBe(true);
    });

    it('is not eligible without a customer or a counterparty', async () => {
        expect(await check({})).toBe(false);
        getForCustomer.mockResolvedValue(null);
        expect(await check({ customer: { id: 1 } } as Partial<Order>)).toBe(false);
    });
});
