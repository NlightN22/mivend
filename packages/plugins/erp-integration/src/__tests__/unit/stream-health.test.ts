import { describe, expect, it } from 'vitest';

import { buildStreamHealthRows } from '../../stream-health';
import type { StreamHealthInput, StreamHealthRow } from '../../stream-health';

function input(overrides: Partial<StreamHealthInput>): StreamHealthInput {
    return {
        contractStreams: [],
        consumedStreams: [],
        ignoredStreams: {},
        topics: {},
        lagByStream: new Map(),
        backlogByStream: new Map(),
        noopByStream: new Map(),
        inboxPendingOlderThanMinutes: 30,
        ...overrides,
    };
}

const find = (rows: ReturnType<typeof buildStreamHealthRows>, s: string): StreamHealthRow =>
    rows.find(r => r.stream === s)!;

describe('buildStreamHealthRows', () => {
    it('keeps a consumed stream with zero backlog and no drift', () => {
        const rows = buildStreamHealthRows(
            input({ contractStreams: ['bank'], consumedStreams: ['bank'], topics: { bank: 't' } }),
        );
        expect(rows).toEqual([
            expect.objectContaining({
                stream: 'bank',
                topic: 't',
                pending: 0,
                failed: 0,
                dependencyMissing: 0,
                drift: null,
            }),
        ]);
    });

    it('flags a contract stream that is not consumed and not ignored', () => {
        const rows = buildStreamHealthRows(input({ contractStreams: ['order-change-result'] }));
        expect(find(rows, 'order-change-result').drift).toBe('NOT_CONSUMED');
    });

    it('does not flag an explicitly ignored contract stream', () => {
        const rows = buildStreamHealthRows(
            input({ contractStreams: ['x'], ignoredStreams: { x: 'outbound only' } }),
        );
        expect(find(rows, 'x')).toMatchObject({ drift: null, ignoredReason: 'outbound only' });
    });

    it('flags a consumed stream missing from the contract', () => {
        const rows = buildStreamHealthRows(input({ consumedStreams: ['old'] }));
        expect(find(rows, 'old').drift).toBe('NOT_IN_CONTRACT');
    });

    it('flags inbox rows for a stream that is neither in contract nor configured', () => {
        const backlogByStream = new Map([
            [
                'ghost',
                {
                    pending: 2,
                    processing: 0,
                    failed: 1,
                    dependencyMissing: 2,
                    replayPending: 0,
                    oldestPendingAt: new Date(0),
                },
            ],
        ]);
        const rows = buildStreamHealthRows(input({ backlogByStream }));
        expect(find(rows, 'ghost')).toMatchObject({
            drift: 'UNKNOWN_STREAM',
            pending: 2,
            failed: 1,
            dependencyMissing: 2,
        });
    });

    it('flags a stream that only has Kafka lag data', () => {
        const lag = { topic: 't', totalLag: '3', polledAt: new Date(0), partitions: [] };
        const rows = buildStreamHealthRows(input({ lagByStream: new Map([['lag-only', lag]]) }));
        expect(find(rows, 'lag-only').drift).toBe('UNKNOWN_STREAM');
    });

    it('carries the 24 h no-op count and last reason onto the stream row', () => {
        const rows = buildStreamHealthRows(
            input({
                consumedStreams: ['bank'],
                noopByStream: new Map([['bank', { count: 4, lastReason: 'missing name/bik' }]]),
            }),
        );
        expect(find(rows, 'bank')).toMatchObject({
            noop24h: 4,
            lastNoopReason: 'missing name/bik',
        });
    });

    it('reports the 24 h contact step failures of a stream and zero for the others', () => {
        const rows = buildStreamHealthRows(
            input({
                consumedStreams: ['counterparty', 'bank'],
                contactFailureByStream: new Map([
                    ['counterparty', { count: 2, lastReason: 'contact step failed: boom' }],
                ]),
            }),
        );
        expect(find(rows, 'counterparty')).toMatchObject({
            contactFailures24h: 2,
            lastContactFailure: 'contact step failed: boom',
        });
        expect(find(rows, 'bank')).toMatchObject({
            contactFailures24h: 0,
            lastContactFailure: null,
        });
    });

    describe('attention (#525)', () => {
        const NOW = new Date('2026-12-22T12:00:00Z');
        const backlog = (o: Record<string, unknown>) => ({
            stream: 'bank',
            pending: 0,
            processing: 0,
            failed: 0,
            dependencyMissing: 0,
            replayPending: 0,
            oldestPendingAt: null,
            ...o,
        });
        const attentionFor = (o: Record<string, unknown> | null): boolean =>
            find(
                buildStreamHealthRows(
                    input({
                        contractStreams: ['bank'],
                        consumedStreams: ['bank'],
                        backlogByStream: new Map(o ? [['bank', backlog(o) as never]] : []),
                        now: NOW,
                    }),
                ),
                'bank',
            ).attention;

        it('is off without a backlog, for a fresh pending row and for parked dependency rows', () => {
            expect(attentionFor(null)).toBe(false);
            expect(
                attentionFor({ pending: 2, oldestPendingAt: new Date('2026-12-22T11:45:00Z') }),
            ).toBe(false);
            expect(attentionFor({ dependencyMissing: 4 })).toBe(false);
        });

        it('lights up for a failed row or a pending row older than 30 minutes', () => {
            expect(attentionFor({ failed: 1 })).toBe(true);
            expect(
                attentionFor({ pending: 1, oldestPendingAt: new Date('2026-12-22T11:29:00Z') }),
            ).toBe(true);
        });
    });
});

describe('inbox attention threshold (#525)', () => {
    const backlog = {
        pending: 1,
        processing: 0,
        failed: 0,
        dependencyMissing: 0,
        replayPending: 0,
        oldestPendingAt: new Date('2026-12-22T09:40:00Z'),
    };
    const now = new Date('2026-12-22T10:00:00Z');
    const attention = (minutes: number): boolean =>
        buildStreamHealthRows(
            input({
                consumedStreams: ['s'],
                backlogByStream: new Map([['s', backlog]]),
                inboxPendingOlderThanMinutes: minutes,
                now,
            }),
        )[0].attention;

    it('flags a pending row older than the row value and not before', () => {
        expect(attention(30)).toBe(false);
        expect(attention(15)).toBe(true);
    });
});
