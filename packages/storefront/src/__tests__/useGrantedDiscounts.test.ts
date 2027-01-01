import { beforeEach, describe, expect, it, vi } from 'vitest';

const shopApi = vi.fn();
vi.mock('../api/client', () => ({ shopApi: (...a: unknown[]) => shopApi(...a) }));

import {
    shipmentTotalMinor,
    useGrantedDiscounts,
    visibleShipments,
} from '../pages/orders/useGrantedDiscounts';

const item = (amountMinor: number, name = 'Product'): never =>
    ({ productId: '1', productName: name, sku: null, amountMinor }) as never;
const shipment = (number: string, items: never[]): never =>
    ({ documentNumber: number, documentDate: null, currencyCode: 'RUB', items }) as never;

describe('shipmentTotalMinor', () => {
    it('sums the integer minor amounts of the rows', () => {
        expect(shipmentTotalMinor({ items: [item(1234), item(66)] })).toBe(1300);
    });
});

describe('visibleShipments', () => {
    it('hides shipments without rows', () => {
        const kept = shipment('2', [item(5)]);
        expect(visibleShipments([shipment('1', []), kept])).toEqual([kept]);
    });
});

describe('useGrantedDiscounts', () => {
    beforeEach(() => shopApi.mockReset());

    it('stays empty (section hidden) when the order has no facts', async () => {
        shopApi.mockResolvedValue({ grantedDiscountsForOrder: [] });
        const { shipments, load } = useGrantedDiscounts();
        await load('1');
        expect(shipments.value).toEqual([]);
    });

    it('keeps shipments in the order the server sent them', async () => {
        shopApi.mockResolvedValue({
            grantedDiscountsForOrder: [shipment('1', [item(1)]), shipment('2', [item(2)])],
        });
        const { shipments, load } = useGrantedDiscounts();
        await load('7');
        expect(shipments.value.map(s => s.documentNumber)).toEqual(['1', '2']);
        expect(shopApi).toHaveBeenCalledWith(expect.anything(), { orderId: '7' });
    });

    it('hides the section when the request fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        shopApi.mockRejectedValueOnce(new Error('boom'));
        const { shipments, load } = useGrantedDiscounts();
        await load('1');
        expect(shipments.value).toEqual([]);
    });

    it('ignores a slower answer of an older request', async () => {
        let release: (v: unknown) => void = () => undefined;
        shopApi.mockImplementationOnce(() => new Promise(r => (release = r)));
        shopApi.mockResolvedValueOnce({ grantedDiscountsForOrder: [shipment('new', [item(1)])] });
        const { shipments, load } = useGrantedDiscounts();
        const first = load('1');
        await load('2');
        release({ grantedDiscountsForOrder: [shipment('old', [item(1)])] });
        await first;
        expect(shipments.value.map(s => s.documentNumber)).toEqual(['new']);
    });
});
