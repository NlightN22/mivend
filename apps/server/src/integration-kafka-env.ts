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

export const TOPIC_ENV_PREFIX = 'INTEGRATION_KAFKA_TOPIC_';

export const topicEnvName = (stream: string): string | undefined =>
    ORDER_EVENT_STREAMS.has(stream)
        ? undefined
        : `${TOPIC_ENV_PREFIX}${stream.toUpperCase().replace(/-/g, '_')}`;

// Topic names follow <writer>.<entity>.events.v1; each stream has an optional env override.
function inboundTopics(env: Env): KafkaConsumerConfig['topics'] {
    const orderTopic = env.INTEGRATION_KAFKA_TOPIC_ORDER_EVENTS ?? 'erp.order.events.v1';
    return Object.fromEntries(
        ALL_INBOUND_STREAMS.map(stream => {
            const name = topicEnvName(stream);
            return [stream, name ? (env[name] ?? `erp.${stream}.events.v1`) : orderTopic];
        }),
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
        topics: inboundTopics(env),
    };
}
