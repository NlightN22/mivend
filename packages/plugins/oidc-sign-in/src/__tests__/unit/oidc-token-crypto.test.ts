import { describe, expect, it } from 'vitest';

import { openToken, parseTokenKey, sealToken } from '../../oidc-token-crypto';

const KEY = parseTokenKey(Buffer.alloc(32, 1).toString('base64'));
const OTHER = parseTokenKey(Buffer.alloc(32, 2).toString('base64'));

describe('provider token sealing', () => {
    it('round-trips a token, with a fresh IV and a versioned prefix each time', () => {
        const a = sealToken(KEY, 'access-token-a');
        const b = sealToken(KEY, 'access-token-a');
        expect(a.startsWith('v1:')).toBe(true);
        expect(a).not.toBe(b);
        expect(a).not.toContain('access-token-a');
        expect(openToken(KEY, a)).toBe('access-token-a');
    });

    it('rejects a tampered value, a wrong key and an unknown version', () => {
        const sealed = sealToken(KEY, 'secret');
        const [v, iv, tag, body] = sealed.split(':');
        const flipped = Buffer.from(body, 'base64');
        flipped[0] ^= 1;
        expect(openToken(KEY, [v, iv, tag, flipped.toString('base64')].join(':'))).toBeNull();
        expect(openToken(OTHER, sealed)).toBeNull();
        expect(openToken(KEY, sealed.replace('v1:', 'v2:'))).toBeNull();
        expect(openToken(KEY, 'garbage')).toBeNull();
    });

    it('refuses a key that is not 32 bytes', () => {
        expect(() => parseTokenKey(Buffer.alloc(16).toString('base64'))).toThrow('32-byte');
    });
});
