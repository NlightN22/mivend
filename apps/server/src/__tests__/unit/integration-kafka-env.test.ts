import { describe, expect, it } from 'vitest';

import { integrationKafkaEnv } from '../../integration-kafka-env';

describe('integrationKafkaEnv', () => {
    it('derives every topic from its stream name, with the order streams on one topic', () => {
        const { topics, brokers, ssl, sasl } = integrationKafkaEnv({});
        expect(topics['price-type']).toBe('erp.price-type.events.v1');
        expect(topics['order-changed']).toBe('erp.order.events.v1');
        expect(topics['order-state']).toBe('erp.order-state.events.v1');
        expect(topics['order-status']).toBe('erp.order-status.events.v1');
        expect(brokers).toEqual(['localhost:9094']);
        expect(ssl).toBeUndefined();
        expect(sasl).toBeUndefined();
    });

    it('keeps the explicit override variables', () => {
        const { topics } = integrationKafkaEnv({
            INTEGRATION_KAFKA_TOPIC_PRICE_TYPE: 'custom.price-type',
            INTEGRATION_KAFKA_TOPIC_ORDER_EVENTS: 'custom.order',
        });
        expect(topics['price-type']).toBe('custom.price-type');
        expect(topics['order-registration-result']).toBe('custom.order');
        expect(topics['order-cancel-result']).toBe('custom.order');
        expect(topics['order-change-result']).toBe('custom.order');
        expect(topics.price).toBe('erp.price.events.v1');
    });

    it('authenticates only when both SASL values are set', () => {
        expect(integrationKafkaEnv({ INTEGRATION_KAFKA_SASL_USERNAME: 'a' }).sasl).toBeUndefined();
        expect(
            integrationKafkaEnv({
                INTEGRATION_KAFKA_SASL_USERNAME: 'a',
                INTEGRATION_KAFKA_SASL_PASSWORD: 'b',
            }).sasl,
        ).toEqual({ mechanism: 'scram-sha-512', username: 'a', password: 'b' });
    });
});
