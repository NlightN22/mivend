import type { KafkaMessage } from 'kafkajs';
import { describe, expect, it } from 'vitest';

import { classifyRebateSettlementMessage, toTransferFact } from '../../rebate-settlement-message';

const UUID = '55555555-5555-4555-8555-555555555555';
const EVENT = '66666666-6666-4666-8666-666666666666';
const base = {
    eventId: EVENT,
    settlementUuid: UUID,
    version: 1,
    occurredAt: '2026-12-14T10:00:00Z',
};

function message(body: unknown, type?: string, framed = true): KafkaMessage {
    const json = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const value = framed ? Buffer.concat([Buffer.from([0, 0, 0, 0, 7]), json]) : json;
    return {
        key: Buffer.from(UUID),
        value,
        offset: '3',
        timestamp: '0',
        attributes: 0,
        headers: type === undefined ? {} : { type: Buffer.from(type) },
    } as KafkaMessage;
}

describe('classifyRebateSettlementMessage', () => {
    it('keys a framed fact by the settlement uuid and the event id', () => {
        const result = classifyRebateSettlementMessage(
            message({ type: 'accepted', ...base }, 'accepted'),
            0,
        );
        expect(result).toMatchObject({
            kind: 'enqueue',
            input: {
                stream: 'rebate-settlement',
                entityId: UUID,
                sourceEventId: EVENT,
                version: '1',
            },
        });
    });

    it('reads plain JSON without the framing too', () => {
        const result = classifyRebateSettlementMessage(
            message({ type: 'accepted', ...base }, undefined, false),
            0,
        );
        expect(result.kind).toBe('enqueue');
    });

    it('skips an unknown type, forward compatible', () => {
        expect(classifyRebateSettlementMessage(message({ type: 'paid', ...base }), 0)).toEqual({
            kind: 'skipped',
            type: 'paid',
        });
    });

    it.each([
        ['broken JSON', '{not json'],
        ['not an object', '[1]'],
        ['no event id', { type: 'accepted', ...base, eventId: '' }],
        ['bad uuid', { type: 'accepted', ...base, settlementUuid: 'x' }],
        ['bad version', { type: 'accepted', ...base, version: 0 }],
        ['rejected without reason', { type: 'rejected', ...base }],
        ['posted without document', { type: 'posted', ...base, erpDocumentId: 'd' }],
    ])('dead-letters %s', (_name, body) => {
        expect(classifyRebateSettlementMessage(message(body, undefined, false), 0).kind).toBe(
            'rejected',
        );
    });

    it('dead-letters a message without value and a header that disagrees with the payload', () => {
        const empty = { ...message({}), value: null } as KafkaMessage;
        expect(classifyRebateSettlementMessage(empty, 0).kind).toBe('rejected');
        const result = classifyRebateSettlementMessage(
            message({ type: 'accepted', ...base }, 'posted'),
            0,
        );
        expect(result.kind).toBe('rejected');
    });
});

describe('toTransferFact', () => {
    it('maps the three fact types', () => {
        expect(toTransferFact({ type: 'accepted', ...base })).toEqual({
            type: 'accepted',
            version: 1,
        });
        expect(
            toTransferFact({ type: 'rejected', ...base, reason: 'stale', detail: 'lower' }),
        ).toEqual({
            type: 'rejected',
            version: 1,
            reason: 'stale: lower',
        });
        expect(
            toTransferFact({
                type: 'posted',
                ...base,
                erpDocumentId: 'd-1',
                erpDocumentNumber: 'N-7',
            }),
        ).toEqual({ type: 'posted', version: 1, documentId: 'd-1', documentNumber: 'N-7' });
    });

    it('returns null for a payload that is not a fact', () => {
        expect(toTransferFact({ type: 'accepted' })).toBeNull();
        expect(toTransferFact({ type: 'unknown', ...base })).toBeNull();
    });
});
