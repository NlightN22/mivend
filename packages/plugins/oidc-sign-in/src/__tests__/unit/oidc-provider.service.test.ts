import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import type { KeyLike } from 'jose';

import { OidcProviderService } from '../../oidc-provider.service';

let ISSUER = '';
let OPTIONS = {
    issuer: '',
    clientId: 'client-a',
    clientSecret: 'secret-a',
    redirectUri: 'https://manager.example.com/oidc/callback',
};
let privateKey: KeyLike;
let jwk: object;
let mintToken: () => Promise<string> = async () => '';
let discoveryIssuer: string | null = null;
let endSessionEndpoint: string | null = null;
let scopesSupported: string[] | null = null;
let tokenExtra: Record<string, unknown> = {};
let tokenRequest: { body: string; authorization: string | undefined } | null = null;

const server = createServer((req, res) => {
    const send = (body: unknown): void => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
    };
    if (req.url?.endsWith('/openid-configuration')) {
        return send({
            issuer: discoveryIssuer ?? ISSUER,
            authorization_endpoint: `${ISSUER}/auth`,
            token_endpoint: `${ISSUER}/token`,
            jwks_uri: `${ISSUER}/certs`,
            ...(scopesSupported ? { scopes_supported: scopesSupported } : {}),
            ...(endSessionEndpoint ? { end_session_endpoint: endSessionEndpoint } : {}),
        });
    }
    if (req.url?.endsWith('/certs')) return send({ keys: [jwk] });
    let body = '';
    req.on('data', chunk => (body += chunk));
    req.on('end', async () => {
        tokenRequest = { body, authorization: req.headers.authorization };
        send({ id_token: await mintToken(), ...tokenExtra });
    });
});

beforeAll(async () => {
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    ISSUER = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    OPTIONS = { ...OPTIONS, issuer: ISSUER };
    const pair = await generateKeyPair('RS256');
    privateKey = pair.privateKey;
    jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
});
afterAll(() => new Promise<void>(done => server.close(() => done())));
afterEach(() => {
    discoveryIssuer = null;
    endSessionEndpoint = null;
    scopesSupported = null;
    tokenExtra = {};
    tokenRequest = null;
});

function token(
    claims: Record<string, unknown>,
    over: { iss?: string; aud?: string; exp?: string } = {},
): Promise<string> {
    return new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(over.iss ?? ISSUER)
        .setAudience(over.aud ?? 'client-a')
        .setExpirationTime(over.exp ?? '5m')
        .sign(privateKey);
}

function stubProvider(idToken: () => Promise<string>, otherIssuer: string | null = null): void {
    mintToken = idToken;
    discoveryIssuer = otherIssuer;
}

describe('OidcProviderService', () => {
    it('builds an authorization URL with PKCE S256, state and nonce', async () => {
        stubProvider(async () => '');
        const url = new URL(
            await new OidcProviderService(OPTIONS).authorizationUrl('st', 'no', 'ver'),
        );
        expect(url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(url.searchParams.get('code_challenge')).not.toBe('ver');
        expect(url.searchParams.get('state')).toBe('st');
        expect(url.searchParams.get('nonce')).toBe('no');
        expect(url.searchParams.get('response_type')).toBe('code');
    });

    it('accepts a valid token and sends the verifier with basic client auth', async () => {
        stubProvider(() => token({ sub: 'u1', email: ' A@Example.com ', nonce: 'n1' }));
        const claims = await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1');
        expect(claims).toMatchObject({ sub: 'u1', email: 'A@Example.com' });
        expect((claims as { idToken: string }).idToken.split('.')).toHaveLength(3);
        expect(tokenRequest?.body).toContain('code_verifier=ver');
        expect(tokenRequest?.authorization).toMatch(/^Basic /);
    });

    it.each([
        ['wrong nonce', () => token({ sub: 'u1', nonce: 'other' })],
        [
            'wrong issuer',
            () => token({ sub: 'u1', nonce: 'n1' }, { iss: 'https://evil.example.com' }),
        ],
        ['wrong audience', () => token({ sub: 'u1', nonce: 'n1' }, { aud: 'client-b' })],
        ['expired', () => token({ sub: 'u1', nonce: 'n1' }, { exp: '-1m' })],
        ['no sub', () => token({ nonce: 'n1' })],
    ])('refuses a token with %s', async (_name, make) => {
        stubProvider(make);
        expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toBeNull();
    });

    it.each([false, 'False'])(
        'names the unverified e-mail (email_verified=%s) as its own refusal',
        async verified => {
            stubProvider(() =>
                token({ sub: 'u1', nonce: 'n1', email: 'a@b.c', email_verified: verified }),
            );
            expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toBe(
                'EMAIL_NOT_VERIFIED',
            );
        },
    );

    it('refuses a token signed by an unknown key', async () => {
        const other = await generateKeyPair('RS256');
        stubProvider(() =>
            new SignJWT({ sub: 'u1', nonce: 'n1' })
                .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
                .setIssuer(ISSUER)
                .setAudience('client-a')
                .setExpirationTime('5m')
                .sign(other.privateKey),
        );
        expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toBeNull();
    });

    it('refuses a discovery document of another issuer', async () => {
        stubProvider(() => token({ sub: 'u1', nonce: 'n1' }), 'https://evil.example.com');
        expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toBeNull();
    });

    it('gives a null email when the claim is absent', async () => {
        stubProvider(() => token({ sub: 'u1', nonce: 'n1' }));
        expect(await new OidcProviderService(OPTIONS).exchange('c', 'v', 'n1')).toMatchObject({
            sub: 'u1',
            email: null,
        });
    });

    it('builds the end-session URL with the hint, client and the manager login as return page', async () => {
        endSessionEndpoint = `${ISSUER}/logout`;
        const url = new URL(
            (await new OidcProviderService(OPTIONS).endSessionUrl('the-id-token'))!,
        );
        expect(url.pathname).toBe('/logout');
        expect(url.searchParams.get('id_token_hint')).toBe('the-id-token');
        expect(url.searchParams.get('client_id')).toBe('client-a');
        expect(url.searchParams.get('post_logout_redirect_uri')).toBe(
            'https://manager.example.com/login',
        );
    });

    it('derives the login button host and icon from the issuer, and nothing when disabled', () => {
        const info = new OidcProviderService({
            ...OPTIONS,
            issuer: 'https://idp.example.com/realms/staff',
        }).publicInfo;
        expect(info).toEqual({
            host: 'idp.example.com',
            iconUrl: 'https://idp.example.com/favicon.ico',
        });
        expect(new OidcProviderService(null).publicInfo).toBeNull();
    });

    it('gives no end-session URL when the provider has no endpoint', async () => {
        expect(await new OidcProviderService(OPTIONS).endSessionUrl('t')).toBeNull();
    });

    it.each(['javascript:alert(1)', 'data:text/html,x', 'http://idp.example.com/logout'])(
        'refuses the end-session endpoint %s',
        async endpoint => {
            endSessionEndpoint = endpoint;
            expect(await new OidcProviderService(OPTIONS).endSessionUrl('t')).toBeNull();
        },
    );

    it('gives no end-session URL when discovery fails, without throwing', async () => {
        discoveryIssuer = 'https://other.example.com';
        expect(await new OidcProviderService(OPTIONS).endSessionUrl('t')).toBeNull();
    });

    it('keeps the access and refresh tokens of the exchange', async () => {
        stubProvider(() => token({ sub: 'u1', nonce: 'n1' }));
        tokenExtra = { access_token: 'at', expires_in: 300, refresh_token: 'rt' };
        expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toMatchObject({
            tokens: { accessToken: 'at', expiresInSeconds: 300, refreshToken: 'rt' },
        });
    });

    it('has no tokens when the answer carries no access token', async () => {
        stubProvider(() => token({ sub: 'u1', nonce: 'n1' }));
        expect(await new OidcProviderService(OPTIONS).exchange('code', 'ver', 'n1')).toMatchObject({
            tokens: null,
        });
    });

    it.each([
        ['feature on and listed', 'https://work.example.com', ['openid', 'offline_access'], true],
        ['feature on, not listed', 'https://work.example.com', ['openid'], false],
        ['feature off, listed', undefined, ['offline_access'], false],
    ])('requests offline_access only when %s', async (_n, workApiBaseUrl, listed, expected) => {
        stubProvider(async () => '');
        scopesSupported = listed;
        const url = new URL(
            await new OidcProviderService({ ...OPTIONS, workApiBaseUrl }).authorizationUrl(
                's',
                'n',
                'v',
            ),
        );
        expect(url.searchParams.get('scope')?.includes('offline_access')).toBe(expected);
    });

    it('refreshes with the refresh token and keeps it when the provider sends no new one', async () => {
        stubProvider(async () => '');
        tokenExtra = { access_token: 'at2', expires_in: 60 };
        const tokens = await new OidcProviderService(OPTIONS).refresh('rt1');
        expect(tokens).toEqual({ accessToken: 'at2', expiresInSeconds: 60, refreshToken: 'rt1' });
        expect(tokenRequest?.body).toContain('grant_type=refresh_token');
    });
});
