import { afterEach, describe, expect, it, vi } from 'vitest';

import { SchemaRegistryClient } from '../../schema-registry.client';
import type { ErpIntegrationPluginOptions } from '../../types';

const OPTIONS: ErpIntegrationPluginOptions = {
    instanceType: 'central',
    kafka: { brokers: ['localhost:9092'], clientId: 'test' },
    kafkaConsumer: {
        brokers: ['localhost:9092'],
        clientId: 'test-consumer',
        groupId: 'test-group',
        topics: {
            category: 't-category',
            organization: 't-organization',
            warehouse: 't-warehouse',
            'price-type': 't-price-type',
            product: 't-product',
            offer: 't-offer',
            price: 't-price',
            stock: 't-stock',
            'storage-location': 't-storage-location',
            'stock-organization': 't-stock-organization',
            unit: 't-unit',
            manufacturer: 't-manufacturer',
            region: 'region',
            'legal-form': 'legal-form',
            'counterparty-contact': 'counterparty-contact',
            'counterparty-group': 'counterparty-group',
            'employee-manager': 'employee-manager',
            'product-group': 'product-group',
            'point-of-sale-type': 'point-of-sale-type',
            setting: 'setting',
            bank: 'bank',
            'bank-account': 'bank-account',
            'product-photo': 't-product-photo',
            'contract-file': 't-contract-file',
            'order-registration-result': 't-order-registration-result',
            'order-changed': 'oc',
            'order-cancel-result': 'ocr',
            department: 't-department',
            counterparty: 'cp',
            'counterparty-credit-balance': 'cpcb',
            user: 'usr',
            'promo-rule': 'pr2',
            'vat-rate': 'vr2',
            'point-of-sale': 'pos2',
            contract: 'contract2',
            'discount-setup': 'dr2',
            'granted-discount': 'gd2',
            'retro-bonus-setup': 'rbr2',
            'granted-retro-bonus': 'grb2',
            position: 'pos3',
            'settlement-document': 'sdoc',
            'settlement-balance': 'sbal',
            'settlement-document-type': 'sdtype',
            'order-status': 'ostat',
            'customer-claim': 'x-customer-claim',
            'sales-correction': 'x-sales-correction',
            'order-correction': 'x-order-correction',
            'goods-and-services-sale': 'x-goods-and-services-sale',
            'customer-goods-return': 'x-customer-goods-return',
            'customer-order-closing': 'x-customer-order-closing',
            'customer-proforma-invoice': 'x-customer-proforma-invoice',
            'issued-vat-invoice': 'x-issued-vat-invoice',
            'incoming-payment-order': 'x-incoming-payment-order',
            'cash-receipt-order': 'x-cash-receipt-order',
            'customer-card-payment': 'x-customer-card-payment',
            'debt-correction': 'x-debt-correction',
            'warehouse-order': 'x-warehouse-order',
            'tl-warehouse-work-result': 'x-tl-warehouse-work-result',
            'order-change-result': 'erp.order.events.v1',
            'order-state': 'erp.order-state.events.v1',
            currency: 'erp.currency.events.v1',
            'contact-info': 'erp.contact-info.events.v1',
            'property-values': 'erp.property-values.events.v1',
            'object-property': 'erp.object-property.events.v1',
            'object-property-value': 'erp.object-property-value.events.v1',
            'multiple-property-value': 'erp.multiple-property-value.events.v1',
            individual: 'erp.individual.events.v1',
            'contact-person': 'erp.contact-person.events.v1',
            'personal-contact': 'erp.personal-contact.events.v1',
            'rebate-settlement': 'erp.rebate-settlement.events.v1',
        },
    },
    schemaRegistry: { url: 'http://registry.test' },
};

afterEach(() => {
    vi.unstubAllGlobals();
});

// Registry unavailability must throw, not invent a schema id: the outbox must retry, not drop.
// Producer-side only (OUTBOUND OrderSubmitted); never crash the process on registry errors.
describe('SchemaRegistryClient.resolveSchemaId', () => {
    it('resolves and caches the schema id for a given subject', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ id: 7 }),
        });
        vi.stubGlobal('fetch', fetchMock);

        const client = new SchemaRegistryClient(OPTIONS);
        const id = await client.resolveSchemaId('mivend.order.commands.v1', {
            type: 'object',
        });
        expect(id).toBe(7);

        await client.resolveSchemaId('mivend.order.commands.v1', {
            type: 'object',
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('throws (does not swallow) when the Registry is unreachable', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => 'down' }),
        );
        const client = new SchemaRegistryClient(OPTIONS);
        await expect(
            client.resolveSchemaId('mivend.order.commands.v1', { type: 'object' }),
        ).rejects.toThrow(/503/);
    });
});
