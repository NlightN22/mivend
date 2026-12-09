import { create, fromJson, toBinary } from '@bufbuild/protobuf';
import type { JsonObject } from '@bufbuild/protobuf';
import type { RequestContext } from '@vendure/core';
import type { KafkaMessage } from 'kafkajs';

import type { IntegrationInboxProcessorService } from './integration-inbox-processor.service';
import type { IntegrationInboxService } from './integration-inbox.service';
import { ENVELOPE_INNER_SCHEMA, SCHEMA_BY_STREAM } from './kafka-consumer-schemas';
import { storeClassified } from './kafka-consumer-store';
import { classifyEnvelopeMessage, classifyInboundMessage } from './kafka-inbound-message';
import type { ClassifiedKafkaMessage } from './kafka-inbound-message';
import type { InboundStream } from './types';

export type SyntheticStream = keyof typeof SCHEMA_BY_STREAM;

export interface SyntheticMessage {
    stream: SyntheticStream;
    entityId: string;
    version?: string;
    eventId?: string;
    fields?: JsonObject;
}

const MAX_DRAIN_ROUNDS = 100;

export function encodeSyntheticMessage(message: SyntheticMessage): Uint8Array {
    const schema = SCHEMA_BY_STREAM[message.stream];
    if (!schema) throw new Error(`No schema registered for stream ${message.stream}`);
    const version = message.version ?? '1';
    const json: JsonObject = {
        ...message.fields,
        eventId: message.eventId ?? `synthetic-${message.stream}-${message.entityId}-${version}`,
        entityId: message.entityId,
        version,
    };
    const inner = ENVELOPE_INNER_SCHEMA[message.stream];
    if (!inner) return toBinary(schema, fromJson(schema, json));
    const changed = fromJson(inner, json);
    return toBinary(schema, create(schema, { event: { case: 'changed', value: changed } }));
}

export function classifySyntheticMessage(message: SyntheticMessage): ClassifiedKafkaMessage {
    const schema = SCHEMA_BY_STREAM[message.stream];
    const value = Buffer.from(encodeSyntheticMessage(message));
    const kafkaMessage = { value, key: null, offset: '0' } as unknown as KafkaMessage;
    const inner = ENVELOPE_INNER_SCHEMA[message.stream];
    const classified = inner
        ? classifyEnvelopeMessage(message.stream, schema, inner, kafkaMessage, 0)
        : classifyInboundMessage(message.stream, schema, kafkaMessage, 0);
    if (classified.kind === 'skipped') throw new Error(`Synthetic ${message.stream} was skipped`);
    return classified;
}

export async function enqueueSyntheticMessages(
    inbox: IntegrationInboxService,
    ctx: RequestContext,
    messages: SyntheticMessage[],
): Promise<void> {
    for (const message of messages) {
        const classified = classifySyntheticMessage(message);
        await storeClassified(inbox, ctx, classified, message.stream as InboundStream, '0');
    }
}

export async function drainInbox(
    processor: Pick<IntegrationInboxProcessorService, 'processPendingBatch'>,
): Promise<{ processed: number; failed: number }> {
    let processed = 0;
    let failed = 0;
    for (let round = 0; round < MAX_DRAIN_ROUNDS; round++) {
        const batch = await processor.processPendingBatch();
        if (batch.claimed === 0) return { processed, failed };
        processed += batch.processed;
        failed += batch.failed;
    }
    throw new Error(`Inbox did not drain in ${MAX_DRAIN_ROUNDS} rounds`);
}

export async function deliverSyntheticMessages(
    inbox: IntegrationInboxService,
    processor: Pick<IntegrationInboxProcessorService, 'processPendingBatch'>,
    ctx: RequestContext,
    messages: SyntheticMessage[],
): Promise<{ processed: number; failed: number }> {
    await enqueueSyntheticMessages(inbox, ctx, messages);
    return drainInbox(processor);
}
