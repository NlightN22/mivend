import type { EachMessagePayload } from 'kafkajs';

import { ENVELOPE_INNER_SCHEMA, JSON_STREAMS, SCHEMA_BY_STREAM } from './kafka-consumer-schemas';
import { classifyEnvelopeMessage, classifyInboundMessage } from './kafka-inbound-message';
import { classifyRebateSettlementMessage } from './rebate-settlement-message';
import type { InboundStream } from './types';

export function hasStreamSchema(stream: string): boolean {
    return JSON_STREAMS.includes(stream as InboundStream) || stream in SCHEMA_BY_STREAM;
}

export function classifyStreamMessage(
    stream: InboundStream,
    message: EachMessagePayload['message'],
    partition: number,
): ReturnType<typeof classifyEnvelopeMessage> {
    if (JSON_STREAMS.includes(stream)) return classifyRebateSettlementMessage(message, partition);
    const schema = SCHEMA_BY_STREAM[stream as keyof typeof SCHEMA_BY_STREAM];
    if (!schema) throw new Error(`No schema registered for stream ${stream}`);
    const inner = ENVELOPE_INNER_SCHEMA[stream as keyof typeof SCHEMA_BY_STREAM];
    return inner
        ? classifyEnvelopeMessage(stream, schema, inner, message, partition)
        : classifyInboundMessage(stream, schema, message, partition);
}
