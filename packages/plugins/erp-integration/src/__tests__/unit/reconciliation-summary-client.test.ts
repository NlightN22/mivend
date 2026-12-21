import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReconciliationSummaryClient } from '../../reconciliation-summary.client';
import type { ErpIntegrationPluginOptions } from '../../types';

const OPTIONS: ErpIntegrationPluginOptions = {
    instanceType: 'central',
    kafka: { brokers: ['x'], clientId: 'x' },
    kafkaConsumer: {
        brokers: ['x'],
        clientId: 'x',
        groupId: 'x',
        topics: {
            category: 'c',
            organization: 'o',
            warehouse: 'w',
            'price-type': 'pt',
            product: 'p',
            offer: 'of',
            price: 'pr',
            stock: 's',
            'storage-location': 'sl',
            'stock-organization': 'so',
            unit: 'unit',
            manufacturer: 'manufacturer',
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
            'product-photo': 'product-photo',
            'contract-file': 'contract-file',
            'order-registration-result': 'orr',
            'order-changed': 'oc',
            'order-cancel-result': 'ocr',
            department: 'dept',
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
    schemaRegistry: { url: 'http://x' },
    reconciliationApiUrl: 'https://is.test',
    reconciliationApiKey: 'secret-key',
};

afterEach(() => {
    vi.unstubAllGlobals();
});

// Never return an empty or zeroed summary on failure: callers would read it as 0 discrepancies.
// The client throws after exhausting retries instead of returning a fallback.
describe('ReconciliationSummaryClient.fetchSummaries', () => {
    it('sends the X-Api-Key header and the aggregateType query param', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => [
                { aggregateType: 'product', count: 5, activeCount: 4, lastModifiedMax: null },
            ],
        });
        vi.stubGlobal('fetch', fetchMock);

        const client = new ReconciliationSummaryClient(OPTIONS);
        const result = await client.fetchSummaries('product');

        expect(result).toEqual([
            { aggregateType: 'product', count: 5, activeCount: 4, lastModifiedMax: null },
        ]);
        const [url, init] = fetchMock.mock.calls[0];
        expect(String(url)).toContain('aggregateType=product');
        expect(String(url)).not.toContain('excludeDeletedWarehouse');
        expect((init as { headers: Record<string, string> }).headers['X-Api-Key']).toBe(
            'secret-key',
        );
    });

    // Issue #90's follow-up (upstream#111): "stock"'s activeCount otherwise counts stock
    // tied to a since-deleted warehouse, which mivend structurally can't track locally.
    it('adds excludeDeletedWarehouse=true only for aggregateType=stock', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
        vi.stubGlobal('fetch', fetchMock);

        const client = new ReconciliationSummaryClient(OPTIONS);
        await client.fetchSummaries('stock');

        const [url] = fetchMock.mock.calls[0];
        expect(String(url)).toContain('aggregateType=stock');
        expect(String(url)).toContain('excludeDeletedWarehouse=true');
    });

    it('retries a transient failure and succeeds on a later attempt', async () => {
        const fetchMock = vi
            .fn()
            .mockRejectedValueOnce(new Error('network blip'))
            .mockResolvedValueOnce({ ok: true, json: async () => [] });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
            fn();
            return 0 as unknown as NodeJS.Timeout;
        }) as never);

        const client = new ReconciliationSummaryClient(OPTIONS);
        const result = await client.fetchSummaries();

        expect(result).toEqual([]);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('throws (never returns a fallback) after exhausting all retries', async () => {
        const fetchMock = vi.fn().mockRejectedValue(new Error('still down'));
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
            fn();
            return 0 as unknown as NodeJS.Timeout;
        }) as never);

        const client = new ReconciliationSummaryClient(OPTIONS);
        await expect(client.fetchSummaries('product')).rejects.toThrow('still down');
    });

    it('throws naming the missing key when the base URL is not configured', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
        const client = new ReconciliationSummaryClient({
            ...OPTIONS,
            reconciliationApiUrl: undefined,
        });
        await expect(client.fetchSummaries('product')).rejects.toThrow(
            'INTEGRATION_SERVICE_BASE_URL',
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('throws on a non-2xx response instead of returning an empty array', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: false,
            status: 503,
            text: async () => 'service unavailable',
        });
        vi.stubGlobal('fetch', fetchMock);
        vi.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
            fn();
            return 0 as unknown as NodeJS.Timeout;
        }) as never);

        const client = new ReconciliationSummaryClient(OPTIONS);
        await expect(client.fetchSummaries('product')).rejects.toThrow('503');
    });
});
