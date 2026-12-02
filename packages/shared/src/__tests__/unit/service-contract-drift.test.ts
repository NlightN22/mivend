import { describe, expect, it } from 'vitest';
import {
    compareContract,
    latestSemverTag,
    openApiPathFingerprint,
} from '../../service-contract-drift';

const doc = (extra: Record<string, unknown> = {}) => ({
    paths: {
        '/resolve-query': { post: { responses: { '200': { $ref: '#/components/schemas/Resp' } } } },
        '/health': { get: {} },
    },
    components: {
        schemas: {
            Resp: { properties: { facets: { $ref: '#/components/schemas/Facets' } } },
            Facets: { properties: { manufacturer: { type: 'array' } } },
            Unrelated: { type: 'string' },
            ...extra,
        },
    },
});

describe('compareContract', () => {
    it('is ok on equal values and drift on different ones', () => {
        expect(compareContract('s', 'a', 'a').status).toBe('ok');
        expect(compareContract('s', 'a', 'b').status).toBe('drift');
    });

    it('never reports ok when the source cannot be read or nothing is pinned', () => {
        expect(compareContract('s', 'a', null).status).toBe('unchecked');
        expect(compareContract('s', null, 'a').status).toBe('unchecked');
    });
});

describe('openApiPathFingerprint', () => {
    it('is stable against key order and unrelated schemas', () => {
        const base = openApiPathFingerprint(doc(), '/resolve-query');
        expect(openApiPathFingerprint(doc({ Another: { type: 'number' } }), '/resolve-query')).toBe(
            base,
        );
    });

    it('changes when a reached schema changes', () => {
        const changed = doc({ Facets: { properties: { characteristics: { type: 'array' } } } });
        expect(openApiPathFingerprint(changed, '/resolve-query')).not.toBe(
            openApiPathFingerprint(doc(), '/resolve-query'),
        );
    });

    it('is null for a path the document lacks', () => {
        expect(openApiPathFingerprint(doc(), '/missing')).toBeNull();
    });
});

describe('latestSemverTag', () => {
    it('picks the highest numeric version, not the lexical one', () => {
        expect(latestSemverTag(['v0.9.1', 'v0.11.0', 'v0.10.1', 'nightly'])).toBe('v0.11.0');
    });

    it('is null without a semver tag', () => {
        expect(latestSemverTag(['main'])).toBeNull();
    });
});
