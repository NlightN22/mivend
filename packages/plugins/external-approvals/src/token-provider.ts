import { Inject, Injectable } from '@nestjs/common';
import { readFile } from 'fs/promises';

import { ApprovalsClientError } from './approvals-errors';
import { DEFAULT_REQUEST_TIMEOUT_MS, EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

const EXPIRY_MARGIN_MS = 30_000;
const DEFAULT_TTL_S = 300;

// OAuth2 client_credentials; the cached token and the secret never reach a log or an error message.
@Injectable()
export class TokenProvider {
    private cached: { token: string; expiresAt: number } | null = null;

    constructor(
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
        private readonly now: () => number = Date.now,
    ) {}

    async getToken(forceRefresh = false): Promise<string> {
        if (!forceRefresh && this.cached && this.now() < this.cached.expiresAt) {
            return this.cached.token;
        }
        this.cached = await this.fetchToken();
        return this.cached.token;
    }

    private async readSecret(): Promise<string | undefined> {
        const { clientSecret, clientSecretFile } = this.options;
        if (clientSecret) return clientSecret;
        if (!clientSecretFile) return undefined;
        try {
            return (await readFile(clientSecretFile, 'utf8')).trim() || undefined;
        } catch {
            throw new ApprovalsClientError('not-configured', 'client secret file cannot be read');
        }
    }

    private async fetchToken(): Promise<{ token: string; expiresAt: number }> {
        const { tokenUrl, clientId } = this.options;
        const secret = await this.readSecret();
        if (!tokenUrl || !clientId || !secret) {
            throw new ApprovalsClientError(
                'not-configured',
                'external approvals auth is not configured',
            );
        }
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
        );
        try {
            const response = await fetch(tokenUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'client_credentials',
                    client_id: clientId,
                    client_secret: secret,
                }),
                signal: controller.signal,
                redirect: 'error',
            });
            if (!response.ok) {
                throw new ApprovalsClientError(
                    'token',
                    `token endpoint returned ${response.status}`,
                );
            }
            const json = (await response.json()) as {
                access_token?: unknown;
                expires_in?: unknown;
            };
            if (typeof json.access_token !== 'string' || json.access_token === '') {
                throw new ApprovalsClientError('token', 'token endpoint returned no access token');
            }
            const ttlS = typeof json.expires_in === 'number' ? json.expires_in : DEFAULT_TTL_S;
            return {
                token: json.access_token,
                expiresAt: this.now() + ttlS * 1000 - EXPIRY_MARGIN_MS,
            };
        } catch (err) {
            if (err instanceof ApprovalsClientError) throw err;
            throw new ApprovalsClientError(
                controller.signal.aborted ? 'timeout' : 'network',
                controller.signal.aborted ? 'token request timed out' : 'token request failed',
            );
        } finally {
            clearTimeout(timer);
        }
    }
}
