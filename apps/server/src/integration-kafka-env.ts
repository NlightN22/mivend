import path from 'path';
import { readFileSync } from 'fs';
import { ALL_INBOUND_STREAMS, type KafkaConsumerConfig } from '@mivend/plugin-erp-integration';

type Env = Record<string, string | undefined>;

// All ERP order events share one topic, routed by the message header `type`; see kafka-consumer.service.ts.
const ORDER_EVENT_STREAMS: ReadonlySet<string> = new Set([
    'order-registration-result',
    'order-changed',
    'order-cancel-result',
    'order-change-result',
]);

// Topic names follow <writer>.<entity>.events.v1.
function inboundTopics(): KafkaConsumerConfig['topics'] {
    return Object.fromEntries(
        ALL_INBOUND_STREAMS.map(stream => [
            stream,
            ORDER_EVENT_STREAMS.has(stream) ? 'erp.order.events.v1' : `erp.${stream}.events.v1`,
        ]),
    ) as KafkaConsumerConfig['topics'];
}

// Broker connection shared by the producer and the consumer; client and group ids stay with the caller.
export function integrationKafkaEnv(
    env: Env,
): Pick<KafkaConsumerConfig, 'brokers' | 'ssl' | 'sasl' | 'topics'> {
    const caPath = env.INTEGRATION_KAFKA_CA_PATH;
    const username = env.INTEGRATION_KAFKA_SASL_USERNAME;
    const password = env.INTEGRATION_KAFKA_SASL_PASSWORD;
    return {
        brokers: (env.INTEGRATION_KAFKA_BROKERS ?? 'localhost:9094').split(','),
        ssl: caPath ? { ca: [readFileSync(path.resolve(__dirname, caPath), 'utf-8')] } : undefined,
        sasl: username && password ? { mechanism: 'scram-sha-512', username, password } : undefined,
        topics: inboundTopics(),
    };
}
