import { describe, expect, it, vi } from 'vitest';

import { createReconciliationTask } from '../../reconciliation.scheduled-task';
import type { ErpIntegrationPluginOptions } from '../../types';

function makeOptions(
    instanceType: 'central' | 'branch',
    kafkaEnabled = true,
): ErpIntegrationPluginOptions {
    return {
        instanceType,
        kafkaEnabled,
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
        reconciliationApiKey: 'test-key',
    };
}

// Mirrors createIntegrationOutboxTask's own gating test shape exactly, per issue #84's
// instruction to mirror that task's central/kafkaEnabled gate.
describe('createReconciliationTask', () => {
    it('skips on a branch instance', async () => {
        const runComparison = vi.fn();
        const task = createReconciliationTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: { get: () => ({ runComparison }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(runComparison).not.toHaveBeenCalled();
    });

    it('skips when kafkaEnabled is false, even on a central instance', async () => {
        const runComparison = vi.fn();
        const task = createReconciliationTask(makeOptions('central', false));
        const result = await task.options.execute({
            injector: { get: () => ({ runComparison }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(runComparison).not.toHaveBeenCalled();
    });

    it('runs the comparison as a scheduled trigger on a central instance with Kafka enabled', async () => {
        const runComparison = vi
            .fn()
            .mockResolvedValue({ checked: 5, issuesFound: 0, skipped: [] });
        const task = createReconciliationTask(makeOptions('central', true));
        const result = await task.options.execute({
            injector: { get: () => ({ runComparison }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(runComparison).toHaveBeenCalledWith({ triggeredBy: 'scheduled' });
        expect(result).toEqual({ checked: 5, issuesFound: 0, skipped: [] });
    });
});
