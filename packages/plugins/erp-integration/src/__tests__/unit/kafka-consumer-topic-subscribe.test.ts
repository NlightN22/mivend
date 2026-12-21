import { testRequestContext } from 'shared';
import { testRequestContextService } from '../test-request-context-service';
import { EventEmitter } from 'events';

import { create, toBinary } from '@bufbuild/protobuf';
import { ErpOrderEventSchema, OrderChangedSchema } from '@nlightn22/event-contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const CONSUMER_EVENTS = {
    CONNECT: 'consumer.connect',
    DISCONNECT: 'consumer.disconnect',
    CRASH: 'consumer.crash',
};

// Same fake shape as kafka-consumer-crash-retry.test.ts's own FakeConsumer — subscribe is
// per-call rejectable here (via subscribeImpl) to drive the per-topic isolation this test covers.
class FakeConsumer extends EventEmitter {
    events = CONSUMER_EVENTS;
    connect = vi.fn().mockResolvedValue(undefined);
    run = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn().mockResolvedValue(undefined);
    subscribeImpl: (args: { topic: string }) => Promise<void> = async () => undefined;
    subscribe = vi.fn((args: { topic: string }) => this.subscribeImpl(args));
}

const createdConsumers: FakeConsumer[] = [];

vi.mock('kafkajs', () => ({
    Kafka: class {
        consumer(): FakeConsumer {
            const c = new FakeConsumer();
            createdConsumers.push(c);
            return c;
        }
    },
}));

// Imported after the mock so KafkaConsumerService picks up the mocked `Kafka`.
import { KafkaConsumerService } from '../../kafka-consumer.service';
import type { ErpIntegrationPluginOptions } from '../../types';

function makeOptions(): ErpIntegrationPluginOptions {
    return {
        instanceType: 'central',
        kafkaEnabled: true,
        kafka: { brokers: ['x'], clientId: 'x' },
        kafkaConsumer: {
            brokers: ['x'],
            clientId: 'x',
            groupId: 'mivend-central-hub',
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
                'order-registration-result': 'erp.order.events.v1',
                'order-changed': 'erp.order.events.v1',
                'order-cancel-result': 'erp.order.events.v1',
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
    };
}

describe('KafkaConsumerService per-topic subscribe isolation', () => {
    beforeEach(() => {
        createdConsumers.length = 0;
    });

    it('subscribes to every topic and calls run() when all succeed (no regression)', async () => {
        const service = new KafkaConsumerService(
            makeOptions(),
            { enqueue: vi.fn() } as never,
            { getRepository: () => ({ upsert: vi.fn().mockResolvedValue(undefined) }) } as never,
            testRequestContextService,
        );
        await service.start();

        expect(createdConsumers[0].subscribe).toHaveBeenCalledTimes(67);
        expect(createdConsumers[0].subscribe).toHaveBeenCalledWith(
            expect.objectContaining({ topic: 'erp.rebate-settlement.events.v1' }),
        );
        expect(createdConsumers[0].run).toHaveBeenCalledTimes(1);
    });

    it('does not subscribe to a topic whose stream has no schema', async () => {
        const options = makeOptions();
        (options.kafkaConsumer.topics as Record<string, string>)['no-schema'] = 'orphan-topic';
        const service = new KafkaConsumerService(
            options,
            { enqueue: vi.fn() } as never,
            { getRepository: () => ({ upsert: vi.fn().mockResolvedValue(undefined) }) } as never,
            testRequestContextService,
        );
        await service.start();

        expect(createdConsumers[0].subscribe).toHaveBeenCalledTimes(67);
        expect(createdConsumers[0].subscribe).not.toHaveBeenCalledWith(
            expect.objectContaining({ topic: 'orphan-topic' }),
        );
    });

    // Guards against one topic's ACL denial aborting the subscribe loop and starving the other topics.
    it('skips a topic whose subscribe() rejects (e.g. ACL denial) and still consumes the rest', async () => {
        const service = new KafkaConsumerService(
            makeOptions(),
            { enqueue: vi.fn() } as never,
            { getRepository: () => ({ upsert: vi.fn().mockResolvedValue(undefined) }) } as never,
            testRequestContextService,
        );
        const consumerPromise = service.start();

        // subscribeImpl must be set synchronously before the await: connect() resolves on the same
        // microtask turn, so the consumer is already in createdConsumers when subscribe() is called.
        await Promise.resolve();
        createdConsumers[0].subscribeImpl = async ({ topic }) => {
            if (topic === 'sl') {
                throw new Error('Not authorized to access topics: [Topic authorization failed]');
            }
        };

        await consumerPromise;

        expect(createdConsumers[0].subscribe).toHaveBeenCalledTimes(67);
        // run() must still be reached even though one subscribe() rejected.
        expect(createdConsumers[0].run).toHaveBeenCalledTimes(1);
    });

    it('still calls run() (idle, not a crash) when every topic fails to subscribe', async () => {
        const service = new KafkaConsumerService(
            makeOptions(),
            { enqueue: vi.fn() } as never,
            { getRepository: () => ({ upsert: vi.fn().mockResolvedValue(undefined) }) } as never,
            testRequestContextService,
        );
        const consumerPromise = service.start();

        await Promise.resolve();
        createdConsumers[0].subscribeImpl = async () => {
            throw new Error('Not authorized to access topics: [Topic authorization failed]');
        };

        await expect(consumerPromise).resolves.toBeUndefined();
        expect(createdConsumers[0].run).toHaveBeenCalledTimes(1);
    });

    it('subscribes to the shared order topic once and routes its messages by type', async () => {
        const enqueue = vi.fn();
        const enqueueRejected = vi.fn();
        const service = new KafkaConsumerService(
            makeOptions(),
            { enqueue, enqueueRejected } as never,
            { getRepository: () => ({ upsert: vi.fn().mockResolvedValue(undefined) }) } as never,
            testRequestContextService,
        );
        await service.start();

        const orderSubscriptions = createdConsumers[0].subscribe.mock.calls.filter(
            ([args]) => args.topic === 'erp.order.events.v1',
        );
        expect(orderSubscriptions).toHaveLength(1);

        const { eachMessage } = createdConsumers[0].run.mock.calls[0][0];
        const event = toBinary(
            ErpOrderEventSchema,
            create(ErpOrderEventSchema, {
                event: {
                    case: 'changed',
                    value: create(OrderChangedSchema, { entityId: 'e-1', eventId: 'ev-1' }),
                },
            }),
        );
        interface KafkaMessageResult {
            topic: string;
            partition: number;
            message: {
                key: Buffer<ArrayBuffer>;
                value: Buffer<ArrayBuffer>;
                offset: string;
                headers: { type: Buffer<ArrayBuffer> };
            };
        }

        const kafkaMessage = (type: string, value: Uint8Array): KafkaMessageResult => ({
            topic: 'erp.order.events.v1',
            partition: 0,
            message: {
                key: Buffer.from('o-1'),
                value: Buffer.from(value),
                offset: '1',
                headers: { type: Buffer.from(type) },
            },
        });
        await eachMessage(kafkaMessage('changed', event));
        await eachMessage(kafkaMessage('future-type', Uint8Array.of(9)));

        expect(enqueue).toHaveBeenCalledTimes(1);
        expect(enqueue).toHaveBeenCalledWith(
            testRequestContext,
            expect.objectContaining({ stream: 'order-changed', entityId: 'e-1' }),
        );
        expect(enqueueRejected).not.toHaveBeenCalled();
    });
});
