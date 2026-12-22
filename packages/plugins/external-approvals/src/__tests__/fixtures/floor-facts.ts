import type { FloorFacts } from '../../floor-facts';

export const floorFacts: FloorFacts = {
    orderUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    orderCode: 'ORD-200',
    currency: 'RUB',
    counterpartyErpId: 'counterparty-erp-1',
    counterpartyId: 41,
    counterpartyName: 'Customer 123 LLC',
    managerErpId: 'manager-erp-1',
    lines: [
        {
            productId: 'product-erp-1',
            productName: 'Product 1',
            quantity: 3,
            unitPrice: 9_999,
            referencePrice: 9_999,
            floorPrice: 10_001,
            purchasePrice: 8_005,
        },
        {
            productId: 'product-erp-2',
            productName: 'Product 2',
            quantity: 1,
            unitPrice: 29,
            referencePrice: null,
            floorPrice: 30,
            purchasePrice: null,
        },
    ],
};
