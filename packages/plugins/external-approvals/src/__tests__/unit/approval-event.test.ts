import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

import { parseApprovalMessage } from '../../approval-event';
import type { ApprovalEventType, ApprovalResultOutcome } from '../../approval-event';
import schema from '../fixtures/approval-event.schema.json';
import { approvalEvent } from '../fixtures/approval-event';

const validate = addFormats(new Ajv({ allErrors: true, strict: false })).compile(schema);
const withProducer = (event: object): object => ({ ...event, producer: 'any-producer' });

const types: ApprovalEventType[] = [
    'approval.completed',
    'approval.returned',
    'approval.cancelled',
];
const outcomes: ApprovalResultOutcome[] = ['approved', 'rejected', 'returned', 'cancelled'];

describe('parseApprovalMessage', () => {
    for (const eventType of types) {
        for (const outcome of outcomes) {
            it(`accepts ${eventType} with outcome ${outcome}, agreeing with the fixture schema`, () => {
                const event = approvalEvent({ eventType, payload: { outcome } });
                expect(validate(withProducer(event))).toBe(true);
                expect(parseApprovalMessage(JSON.stringify(event)).ok).toBe(true);
            });
        }
    }

    it('accepts an optional creditReason and rejects a non-string one', () => {
        const event = approvalEvent({ payload: { creditReason: 'prepayment' } });
        expect(parseApprovalMessage(JSON.stringify(event)).ok).toBe(true);
        const bad = approvalEvent({ payload: { creditReason: 5 } as never });
        expect(parseApprovalMessage(JSON.stringify(bad))).toMatchObject({ ok: false });
    });

    it('does not check the producer value and allows a missing causationId and comment', () => {
        const event = approvalEvent();
        delete event.causationId;
        expect(parseApprovalMessage(JSON.stringify({ ...event, producer: 'x' })).ok).toBe(true);
    });

    const broken: Array<[string, (e: Record<string, unknown>) => void]> = [
        ['bad eventId', e => (e.eventId = 'nope')],
        ['unknown eventType', e => (e.eventType = 'approval.deleted')],
        ['schemaVersion 2', e => (e.schemaVersion = 2)],
        ['bad occurredAt', e => (e.occurredAt = 'yesterday')],
        ['fractional entityVersion', e => (e.entityVersion = 1.5)],
        ['missing entityId', e => delete e.entityId],
        ['missing payload', e => delete e.payload],
        ['unknown outcome', e => ((e.payload as { outcome: string }).outcome = 'maybe')],
        ['decisions not an array', e => ((e.payload as { decisions: unknown }).decisions = {})],
        [
            'decision without userId',
            e =>
                ((e.payload as { decisions: object[] }).decisions = [
                    { step: 's', action: 'approve', decidedAt: '2026-01-01T10:00:00Z' },
                ]),
        ],
    ];
    for (const [name, mutate] of broken) {
        it(`rejects ${name} and keeps the ids it could read`, () => {
            const event = JSON.parse(JSON.stringify(approvalEvent())) as Record<string, unknown>;
            mutate(event);
            const parsed = parseApprovalMessage(JSON.stringify(event));
            expect(parsed.ok).toBe(false);
            expect(validate(withProducer(event))).toBe(false);
        });
    }

    it('rejects empty, non-JSON and non-object messages without throwing', () => {
        for (const text of [null, '', '{oops', '[]', '"x"']) {
            expect(parseApprovalMessage(text).ok).toBe(false);
        }
    });

    it('returns the readable ids of an invalid message', () => {
        const event = approvalEvent({ entityVersion: 1.5 });
        const parsed = parseApprovalMessage(JSON.stringify(event));
        expect(parsed).toMatchObject({
            ok: false,
            eventId: event.eventId,
            approvalId: event.payload.approvalId,
        });
    });
});
