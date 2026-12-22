import type { DiscountFacts } from '../../discount-facts';

export const discountFacts: DiscountFacts = {
    orderUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    orderCode: 'ORD-300',
    currency: 'RUB',
    counterparty: { id: 'counterparty-erp-1', name: 'Customer 123 LLC', internalId: 41 },
    initiatorErpId: 'staff-erp-1',
    lines: [
        { lineId: '12', productErpId: 'product-erp-2', reference: 10_000, effective: 6_667 },
        { lineId: '3', productErpId: 'product-erp-1', reference: 20_000, effective: 18_000 },
    ],
};
