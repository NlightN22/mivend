import type { ErpRebateSettlementEvent } from '@nlightn22/event-contracts';
import type { TransferFact } from '@mivend/plugin-rebate';
import type { KafkaMessage } from 'kafkajs';

import {
    classifyDecodedRecord,
    noValueReason,
    rejectedMessage,
    rejectedUndecodable,
} from './kafka-inbound-message';
import type { ClassifiedKafkaMessage } from './kafka-inbound-message';

const STREAM = 'rebate-settlement';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN_TYPES: ReadonlySet<string> = new Set(['accepted', 'rejected', 'posted']);
const CONFLUENT_HEADER_BYTES = 5;

export type ClassifiedRebateSettlement = ClassifiedKafkaMessage | { kind: 'skipped'; type: string };

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

// The topic is JSON behind the Confluent framing (magic byte 0 + schema id); plain JSON never starts with 0.
function parseJson(value: Buffer): unknown {
    const body = value[0] === 0 ? value.subarray(CONFLUENT_HEADER_BYTES) : value;
    return JSON.parse(body.toString('utf-8'));
}

function headerType(message: KafkaMessage): string | undefined {
    const raw = message.headers?.type;
    const value = Array.isArray(raw) ? raw[0] : raw;
    return value === undefined ? undefined : value.toString();
}

function invalidReason(record: Record<string, unknown>): string | null {
    if (!isText(record.eventId)) return 'missing eventId';
    if (!isText(record.settlementUuid) || !UUID.test(record.settlementUuid))
        return 'settlementUuid is not a uuid';
    if (!Number.isInteger(record.version) || (record.version as number) < 1)
        return 'version is not a positive integer';
    if (record.type === 'rejected' && !isText(record.reason)) return 'rejected without reason';
    if (
        record.type === 'posted' &&
        !(isText(record.erpDocumentId) && isText(record.erpDocumentNumber))
    )
        return 'posted without erpDocumentId/erpDocumentNumber';
    return null;
}

// One erp.rebate-settlement.events.v1 message is one fact keyed by the settlement uuid; an unlisted
// type is skipped (forward compatible), a malformed one is dead-lettered with its reason.
export function classifyRebateSettlementMessage(
    message: KafkaMessage,
    partition: number,
): ClassifiedRebateSettlement {
    if (!message.value) return rejectedMessage(STREAM, message, partition, noValueReason(message));
    let parsed: unknown;
    try {
        parsed = parseJson(message.value);
    } catch (err) {
        return rejectedUndecodable(STREAM, message, partition, err);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return rejectedMessage(STREAM, message, partition, {
            reason: 'payload is not an object',
            payload: { key: message.key?.toString() ?? null },
        });
    }
    const record = parsed as Record<string, unknown>;
    const type = typeof record.type === 'string' ? record.type : (headerType(message) ?? '');
    if (!KNOWN_TYPES.has(type)) return { kind: 'skipped', type: type || 'empty' };
    const reason = invalidReason(record);
    if (reason !== null) {
        return rejectedMessage(STREAM, message, partition, {
            reason,
            payload: { key: message.key?.toString() ?? null },
        });
    }
    const header = headerType(message);
    if (header !== undefined && header !== type) {
        return rejectedMessage(STREAM, message, partition, {
            reason: `header type "${header}" does not match payload type "${type}"`,
            payload: { key: message.key?.toString() ?? null },
        });
    }
    const event = record as unknown as ErpRebateSettlementEvent;
    return classifyDecodedRecord(
        STREAM,
        { ...event, entityId: event.settlementUuid },
        message,
        partition,
    );
}

// Maps a stored inbox payload to the fact the status service understands; null when it is not one.
export function toTransferFact(payload: Record<string, unknown>): TransferFact | null {
    if (invalidReason(payload) !== null) return null;
    const version = payload.version as number;
    if (payload.type === 'accepted') return { type: 'accepted', version };
    if (payload.type === 'rejected') {
        const detail = isText(payload.detail) ? `: ${payload.detail}` : '';
        return { type: 'rejected', version, reason: `${String(payload.reason)}${detail}` };
    }
    if (payload.type === 'posted') {
        return {
            type: 'posted',
            version,
            documentId: String(payload.erpDocumentId),
            documentNumber: String(payload.erpDocumentNumber),
        };
    }
    return null;
}
