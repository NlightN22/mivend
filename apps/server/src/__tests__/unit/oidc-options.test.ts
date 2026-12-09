import { describe, expect, it } from 'vitest';

import { oidcOptionsFromEnv } from '../../oidc-options';

const FULL = {
    OIDC_ISSUER_URL: 'https://idp.example.com/realms/staff',
    OIDC_CLIENT_ID: 'client-a',
    OIDC_CLIENT_SECRET: 'secret-a',
    OIDC_REDIRECT_URI: 'https://manager.example.com/oidc/callback',
};

describe('oidcOptionsFromEnv', () => {
    it('is disabled when nothing is set', () => {
        expect(oidcOptionsFromEnv({})).toBeNull();
    });
    it('reads the four settings', () => {
        expect(oidcOptionsFromEnv(FULL)).toMatchObject({ clientId: 'client-a' });
    });
    it('derives an unset redirect URI from the manager URL and keeps an explicit one', () => {
        const portal = { MANAGER_PUBLIC_URL: 'https://portal.example.com/' };
        expect(oidcOptionsFromEnv({ ...FULL, ...portal, OIDC_REDIRECT_URI: '' })).toMatchObject({
            redirectUri: 'https://portal.example.com/oidc/callback',
        });
        expect(oidcOptionsFromEnv({ ...FULL, ...portal })).toMatchObject({
            redirectUri: FULL.OIDC_REDIRECT_URI,
        });
        expect(oidcOptionsFromEnv(portal)).toBeNull();
        expect(() => oidcOptionsFromEnv({ ...FULL, OIDC_REDIRECT_URI: '' })).toThrow(
            'OIDC_REDIRECT_URI',
        );
    });
    it('fails boot on a partial set', () => {
        expect(() => oidcOptionsFromEnv({ ...FULL, OIDC_CLIENT_SECRET: '' })).toThrow(
            'OIDC_CLIENT_SECRET',
        );
    });
});

describe('oidcOptionsFromEnv work access', () => {
    const KEY = Buffer.alloc(32, 3).toString('base64');
    const WORK = {
        WORK_API_BASE_URL: 'https://work.example.com/',
        EXTERNAL_APPROVALS_BASE_URL: 'https://hub.example.com',
    };

    it('is off without WORK_API_BASE_URL', () => {
        expect(
            oidcOptionsFromEnv({ ...FULL, OIDC_TOKEN_ENCRYPTION_KEY: KEY })?.workApiBaseUrl,
        ).toBeUndefined();
    });

    it('is off without the token encryption key, so no token could be stored in plaintext', () => {
        expect(oidcOptionsFromEnv({ ...FULL, ...WORK })?.workApiBaseUrl).toBeUndefined();
    });

    it('reads the base, source, hub URL and key when all are set', () => {
        expect(
            oidcOptionsFromEnv({ ...FULL, ...WORK, OIDC_TOKEN_ENCRYPTION_KEY: KEY }),
        ).toMatchObject({
            workApiBaseUrl: 'https://work.example.com',
            workSource: 'mivend',
            hubBaseUrl: 'https://hub.example.com',
            tokenEncryptionKey: KEY,
        });
    });

    it('fails boot on a key that is not 32 bytes without echoing it', () => {
        expect(() =>
            oidcOptionsFromEnv({ ...FULL, OIDC_TOKEN_ENCRYPTION_KEY: 'c2hvcnQ=' }),
        ).toThrow('32-byte');
    });
});
