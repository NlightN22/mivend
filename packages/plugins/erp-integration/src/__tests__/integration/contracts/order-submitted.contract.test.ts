import { ORDER_COMMANDS_TOPIC } from '@nlightn22/event-contracts';
import { describe, expect, it } from 'vitest';

import { ORDER_SUBMITTED_SCHEMA } from '../../../schemas/order-submitted.schema';
import type { OrderSubmittedPayload } from '../../../schemas/order-submitted.schema';
import { ORDER_EVENTS_SCHEMA } from '../../../schemas/order-events.schema';
import { encodeConfluentMessage } from '../../../wire-format';

// Runs offline: checks required fields and wire envelope layout against a fixed fixture.
// MiVend owns this boundary and is producer-authoritative for its schema.
describe('order.confirmed contract (order-events topic)', () => {
    const FIXTURE: OrderSubmittedPayload = {
        eventId: '11111111-1111-1111-1111-111111111111',
        orderId: 'order-1',
        orderCode: 'ORD-001',
        orderUuid: '22222222-2222-2222-2222-222222222222',
        orderNumber: 'ORD-001',
        organizationId: 'org-1',
        contractId: 'contract-1',
        customerId: 'counterparty-1',
        warehouseId: 'warehouse-1',
        lines: [
            {
                productId: 'product-1',
                quantity: 2,
                priceTypeId: 'price-type-wholesale',
                lineUuid: '33333333-3333-3333-3333-333333333333',
                unitPriceWithTax: 2500,
                lineAmountWithTax: 5000,
                taxRatePercent: 20,
                lineTaxAmount: 833,
                lineDiscountAmountWithTax: 0,
            },
            {
                productId: 'product-2',
                quantity: 1,
                priceTypeId: null,
                lineUuid: '44444444-4444-4444-4444-444444444444',
                unitPriceWithTax: 5000,
                lineAmountWithTax: 5000,
                taxRatePercent: 20,
                lineTaxAmount: 833,
                lineDiscountAmountWithTax: 0,
            },
        ],
        submittedAt: '2026-08-12T00:00:00.000Z',
        totalWithTax: 10000,
        shippingWithTax: 0,
        currencyCode: 'RUB',
        type: 'confirmed',
        reserveUntil: '2026-08-13T00:00:00.000Z',
    };

    it('declares every currently-required field, the consumer needs all of them (#203, #205)', () => {
        expect(ORDER_SUBMITTED_SCHEMA.required).toEqual([
            'eventId',
            'orderId',
            'orderCode',
            'orderUuid',
            'orderNumber',
            'organizationId',
            'contractId',
            'customerId',
            'warehouseId',
            'lines',
            'submittedAt',
            'totalWithTax',
            'shippingWithTax',
            'currencyCode',
        ]);
    });

    it('tolerates unknown extra fields (forward compatibility)', () => {
        expect(ORDER_SUBMITTED_SCHEMA.additionalProperties).toBe(true);
    });

    it('never silently drops a currently-declared property from the schema', () => {
        const declared = Object.keys(ORDER_SUBMITTED_SCHEMA.properties);
        expect(declared).toEqual(
            expect.arrayContaining([
                'eventId',
                'orderId',
                'orderCode',
                'orderUuid',
                'orderNumber',
                'organizationId',
                'contractId',
                'submittedAt',
                'totalWithTax',
                'currencyCode',
                'customerId',
                'warehouseId',
                'lines',
            ]),
        );
    });

    it('declares productId/quantity/lineUuid as the required OrderLineDto fields', () => {
        expect(ORDER_SUBMITTED_SCHEMA.properties.lines.items.required).toEqual([
            'productId',
            'quantity',
            'lineUuid',
            'unitPriceWithTax',
            'lineAmountWithTax',
            'taxRatePercent',
            'lineTaxAmount',
            'lineDiscountAmountWithTax',
        ]);
    });

    it('encodes a fixed fixture payload with the Confluent wire-format envelope header', () => {
        const encoded = encodeConfluentMessage(7, FIXTURE);

        expect(encoded.readUInt8(0)).toBe(0);
        expect(encoded.readUInt32BE(1)).toBe(7);
        expect(JSON.parse(encoded.subarray(5).toString('utf-8'))).toEqual(FIXTURE);
    });

    it('is a oneOf union discriminated by type, with reserveUntil mandatory on confirmed', () => {
        const [confirmed, cancel] = ORDER_EVENTS_SCHEMA.oneOf;
        expect(confirmed.properties.type).toEqual({ const: 'confirmed' });
        expect(confirmed.required).toEqual(
            expect.arrayContaining([...ORDER_SUBMITTED_SCHEMA.required, 'type', 'reserveUntil']),
        );
        expect(cancel.properties.type).toEqual({ const: 'cancel-requested' });
        expect(ORDER_COMMANDS_TOPIC).toBe('mivend.order.commands.v1');
    });
});
