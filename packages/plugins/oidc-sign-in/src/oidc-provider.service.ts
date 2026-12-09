import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { createRemoteJWKSet, jwtVerify } from 'jose';

import { s256Challenge } from './oidc-crypto';
import {
    EmailNotVerifiedError,
    HTTP_TIMEOUT_MS,
    OIDC_PLUGIN_OPTIONS,
    loggerCtx,
} from './oidc.types';
import type { OidcClaims, OidcPluginOptions, OidcTokens } from './oidc.types';

interface Discovery {
    issuer: string;
    authorization_endpoint: string;
    token_endpoint: string;
    jwks_uri: string;
    end_session_endpoint?: string;
    scopes_supported?: string[];
}

const DISCOVERY_TTL_MS = 60 * 60_000;
const SIGNING_ALGORITHMS = ['RS256', 'RS384', 'RS512', 'PS256', 'ES256', 'ES384', 'EdDSA'];

// Talks to the provider only; every failure is logged here and answered as null, so callers cannot leak a reason.
@Injectable()
export class OidcProviderService {
    private discovery: { value: Discovery; at: number } | null = null;
    private jwks: { uri: string; keys: ReturnType<typeof createRemoteJWKSet> } | null = null;

    constructor(@Inject(OIDC_PLUGIN_OPTIONS) private options: OidcPluginOptions | null) {}

    get enabled(): boolean {
        return this.options !== null;
    }

    // Public login-page data derived from the issuer; carries no secret.
    get publicInfo(): { host: string; iconUrl: string } | null {
        if (!this.options) return null;
        const issuer = new URL(this.options.issuer);
        return { host: issuer.hostname, iconUrl: `${issuer.origin}/favicon.ico` };
    }

    get workConfig(): {
        workApiBaseUrl: string | undefined;
        workSource: string;
        hubBaseUrl: string | null;
    } {
        return {
            workApiBaseUrl: this.options?.workApiBaseUrl,
            workSource: this.options?.workSource ?? 'mivend',
            hubBaseUrl: this.options?.hubBaseUrl ?? null,
        };
    }

    private get config(): OidcPluginOptions {
        if (!this.options) throw new Error('OIDC sign-in is not configured');
        return this.options;
    }

    private async discover(): Promise<Discovery> {
        if (this.discovery && Date.now() - this.discovery.at < DISCOVERY_TTL_MS) {
            return this.discovery.value;
        }
        const issuer = this.config.issuer.replace(/\/+$/, '');
        const response = await fetch(`${issuer}/.well-known/openid-configuration`, {
            signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`discovery answered ${response.status}`);
        const value = (await response.json()) as Discovery;
        if (value.issuer !== this.config.issuer) throw new Error('discovery issuer mismatch');
        this.discovery = { value, at: Date.now() };
        return value;
    }

    async authorizationUrl(state: string, nonce: string, verifier: string): Promise<string> {
        const { authorization_endpoint, scopes_supported } = await this.discover().catch(
            (error: Error) => {
                Logger.error(`OIDC discovery failed: ${error.message}`, loggerCtx);
                throw new Error('OIDC sign-in is unavailable');
            },
        );
        const url = new URL(authorization_endpoint);
        url.search = new URLSearchParams({
            response_type: 'code',
            client_id: this.config.clientId,
            redirect_uri: this.config.redirectUri,
            scope: this.requestedScope(scopes_supported),
            state,
            nonce,
            code_challenge: s256Challenge(verifier),
            code_challenge_method: 'S256',
        }).toString();
        return url.toString();
    }

    // offline_access only when the feature is on and the provider lists it, so sign-in never breaks over it.
    private requestedScope(supported: string[] | undefined): string {
        const wantsRefresh =
            !!this.options?.workApiBaseUrl && !!supported?.includes('offline_access');
        return wantsRefresh ? 'openid email offline_access' : 'openid email';
    }

    get postLogoutRedirectUri(): string {
        return `${new URL(this.config.redirectUri).origin}/login`;
    }

    // Null when the provider offers no end-session endpoint or cannot be reached: the caller signs out locally only.
    async endSessionUrl(idToken: string): Promise<string | null> {
        try {
            const { end_session_endpoint } = await this.discover();
            if (!end_session_endpoint) return null;
            const url = new URL(end_session_endpoint);
            const local = ['localhost', '127.0.0.1'].includes(url.hostname);
            if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
                throw new Error('end-session endpoint is not https');
            }
            url.searchParams.set('id_token_hint', idToken);
            url.searchParams.set('client_id', this.config.clientId);
            url.searchParams.set('post_logout_redirect_uri', this.postLogoutRedirectUri);
            return url.toString();
        } catch (error) {
            Logger.warn(`OIDC provider sign-out skipped: ${(error as Error).message}`, loggerCtx);
            return null;
        }
    }

    async exchange(
        code: string,
        verifier: string,
        nonce: string,
    ): Promise<OidcClaims | 'EMAIL_NOT_VERIFIED' | null> {
        try {
            const discovery = await this.discover();
            const answer = await this.requestToken(discovery, {
                grant_type: 'authorization_code',
                code,
                redirect_uri: this.config.redirectUri,
                code_verifier: verifier,
            });
            const claims = await this.verifyIdToken(discovery, answer.idToken, nonce);
            return { ...claims, tokens: answer.tokens };
        } catch (error) {
            Logger.warn(`OIDC code exchange refused: ${(error as Error).message}`, loggerCtx);
            return error instanceof EmailNotVerifiedError ? 'EMAIL_NOT_VERIFIED' : null;
        }
    }

    // Null when the provider refuses the refresh token; the caller then has no usable access token.
    async refresh(refreshToken: string): Promise<OidcTokens | null> {
        try {
            const answer = await this.requestToken(await this.discover(), {
                grant_type: 'refresh_token',
                refresh_token: refreshToken,
            });
            return (
                answer.tokens && {
                    ...answer.tokens,
                    refreshToken: answer.tokens.refreshToken ?? refreshToken,
                }
            );
        } catch (error) {
            Logger.warn(`OIDC token refresh refused: ${(error as Error).message}`, loggerCtx);
            return null;
        }
    }

    private async requestToken(
        discovery: Discovery,
        form: Record<string, string>,
    ): Promise<{ idToken: string; tokens: OidcTokens | null }> {
        const { clientId, clientSecret } = this.config;
        const basic = Buffer.from(
            `${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`,
        ).toString('base64');
        const response = await fetch(discovery.token_endpoint, {
            method: 'POST',
            headers: {
                'content-type': 'application/x-www-form-urlencoded',
                authorization: `Basic ${basic}`,
            },
            body: new URLSearchParams(form),
            signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`token endpoint answered ${response.status}`);
        const body = (await response.json()) as Record<string, unknown>;
        const idToken = typeof body.id_token === 'string' ? body.id_token : '';
        if (idToken === '' && form.grant_type === 'authorization_code') {
            throw new Error('no id_token in the answer');
        }
        const expiresIn = Number(body.expires_in);
        const tokens =
            typeof body.access_token === 'string' && body.access_token !== '' && expiresIn > 0
                ? {
                      accessToken: body.access_token,
                      expiresInSeconds: expiresIn,
                      refreshToken:
                          typeof body.refresh_token === 'string' && body.refresh_token !== ''
                              ? body.refresh_token
                              : null,
                  }
                : null;
        return { idToken, tokens };
    }

    private async verifyIdToken(
        discovery: Discovery,
        idToken: string,
        nonce: string,
    ): Promise<Omit<OidcClaims, 'tokens'>> {
        if (this.jwks?.uri !== discovery.jwks_uri) {
            this.jwks = {
                uri: discovery.jwks_uri,
                keys: createRemoteJWKSet(new URL(discovery.jwks_uri), {
                    timeoutDuration: HTTP_TIMEOUT_MS,
                }),
            };
        }
        const { payload } = await jwtVerify(idToken, this.jwks.keys, {
            issuer: this.config.issuer,
            audience: this.config.clientId,
            algorithms: SIGNING_ALGORITHMS,
            requiredClaims: ['exp', 'sub'],
        });
        if (payload.nonce !== nonce) throw new Error('nonce mismatch');
        if (String(payload.email_verified).toLowerCase() === 'false')
            throw new EmailNotVerifiedError();
        if (typeof payload.sub !== 'string' || payload.sub === '') throw new Error('no sub');
        const email = typeof payload.email === 'string' ? payload.email.trim() : '';
        return { sub: payload.sub, email: email === '' ? null : email, idToken };
    }
}
