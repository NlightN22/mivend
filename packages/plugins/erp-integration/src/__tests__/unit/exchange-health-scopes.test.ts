import { describe, expect, it } from 'vitest';

import { parseDegradedBy, parseScopes } from '../../exchange-health-scopes';

describe('parseScopes', () => {
    it('reads the documented shape and keeps unknown scope codes', () => {
        const scopes = parseScopes([
            {
                scope: 'onec-exchange',
                label: 'x',
                status: 'OK',
                channels: ['ingest', 'pull'],
                summary: 'OK',
            },
            { scope: 'future-scope', status: 'DOWN', channels: ['x'], summary: 'down' },
        ]);
        expect(scopes).toEqual([
            { scope: 'onec-exchange', status: 'OK', channels: ['ingest', 'pull'], summary: 'OK' },
            { scope: 'future-scope', status: 'DOWN', channels: ['x'], summary: 'down' },
        ]);
    });

    it('treats missing or malformed input as an empty list', () => {
        expect(parseScopes(undefined)).toEqual([]);
        expect(parseScopes('x')).toEqual([]);
        expect(parseScopes([null, 1, { status: 'OK' }])).toEqual([]);
    });

    it('never turns an unknown status into OK', () => {
        expect(parseScopes([{ scope: 'parity', status: 'WEIRD' }])[0]).toMatchObject({
            status: 'UNKNOWN',
            channels: [],
            summary: null,
        });
    });
});

describe('parseDegradedBy', () => {
    it('reads entries and defaults the optional fields', () => {
        expect(
            parseDegradedBy([
                {
                    channel: 'publish',
                    scope: 'publication',
                    entity: 'contract',
                    status: 'DEGRADED',
                    reasonCode: 'body-empty-attribute',
                    reason: 'English text',
                },
                { channel: 'parity', scope: 'parity', status: 'BAD', reasonCode: 'parity-stale' },
            ]),
        ).toEqual([
            {
                channel: 'publish',
                scope: 'publication',
                entity: 'contract',
                status: 'DEGRADED',
                reasonCode: 'body-empty-attribute',
                since: null,
            },
            {
                channel: 'parity',
                scope: 'parity',
                entity: null,
                status: 'UNKNOWN',
                reasonCode: 'parity-stale',
                since: null,
            },
        ]);
    });

    it('drops entries without a reason code and tolerates a missing array', () => {
        expect(parseDegradedBy([{ channel: 'pull' }])).toEqual([]);
        expect(parseDegradedBy(undefined)).toEqual([]);
    });
});
