import { describe, expect, it, vi } from 'vitest';

let orderRow: Record<string, unknown> | undefined;
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => (orderRow ? [orderRow] : []),
}));

import { DiscountFactsService } from '../../discount-facts.service';

const ctx = {} as never;
const order = {
    id: 7,
    code: 'ORD-300',
    state: 'PaymentAuthorized',
    currencyCode: 'RUB',
    customerId: 5,
    uuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    approvalState: 'NOT_REQUIRED',
    approvalReason: null,
};
const fact = (over: object = {}): object => ({
    lineId: '1',
    productErpId: 'p-1',
    reference: 10_000,
    effective: 9_000,
    setterErpId: 'staff-1',
    ...over,
});

function service(facts: object[], manager: string | null = 'manager-1'): DiscountFactsService {
    return new DiscountFactsService(
        {} as never,
        {
            getForCustomer: async () => ({
                erpId: 'cp-1',
                legalName: 'Customer 123 LLC',
                shortName: 'C123',
                managerErpId: manager,
            }),
        } as never,
        { forOrder: vi.fn(async () => facts) } as never,
    );
}

describe('DiscountFactsService', () => {
    it('is not required for a cancelled order and for an order without a judged manual discount', async () => {
        orderRow = { ...order, state: 'Cancelled' };
        expect((await service([fact()]).load(ctx, 7)).outcome).toBe('none');
        orderRow = order;
        expect((await service([]).load(ctx, 7)).outcome).toBe('none');
    });

    it('drops a line whose discount rounds to nothing in the sent prices', async () => {
        orderRow = order;
        expect((await service([fact({ effective: 9_999 })]).load(ctx, 7)).outcome).toBe('request');
        expect(
            (await service([fact({ reference: 10_000, effective: 9_999.9 })]).load(ctx, 7)).outcome,
        ).toBe('none');
    });

    it('takes the setter as initiator and falls back to the assigned manager', async () => {
        orderRow = order;
        const bySetter = await service([fact()]).load(ctx, 7);
        expect(bySetter).toMatchObject({
            outcome: 'request',
            facts: { initiatorErpId: 'staff-1' },
        });
        const byManager = await service([fact({ setterErpId: null })]).load(ctx, 7);
        expect(byManager).toMatchObject({ facts: { initiatorErpId: 'manager-1' } });
    });

    it('holds the order when nobody can be the initiator or a product has no ERP id', async () => {
        orderRow = order;
        expect(await service([fact({ setterErpId: null })], null).load(ctx, 7)).toMatchObject({
            outcome: 'decision',
            code: 'DISCOUNT_NO_MANAGER',
        });
        expect(await service([fact({ productErpId: '' })]).load(ctx, 7)).toMatchObject({
            outcome: 'decision',
            code: 'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
        });
    });
});
