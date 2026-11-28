import { Inject, Injectable } from '@nestjs/common';

import { ApprovalsClientError } from './approvals-errors';
import { TokenProvider } from './token-provider';
import { DEFAULT_REQUEST_TIMEOUT_MS, EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

export interface ApprovalsHttpResponse {
    status: number;
    body: unknown;
}

// One attempt per call; the outbox row is the retry. A redirect is an error so the token never follows it.
@Injectable()
export class ApprovalsClient {
    constructor(
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
        private readonly tokens: TokenProvider,
    ) {}

    async createApproval(body: unknown, idempotencyKey: string): Promise<ApprovalsHttpResponse> {
        if (!this.options.baseUrl) {
            throw new ApprovalsClientError(
                'not-configured',
                'external approvals base URL is not configured',
            );
        }
        const first = await this.post(body, idempotencyKey, await this.tokens.getToken());
        if (first.status !== 401) return first;
        return this.post(body, idempotencyKey, await this.tokens.getToken(true));
    }

    private async post(body: unknown, key: string, token: string): Promise<ApprovalsHttpResponse> {
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
        );
        try {
            const response = await fetch(new URL('/api/v1/approvals', this.options.baseUrl), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                    'Idempotency-Key': key,
                },
                body: JSON.stringify(body),
                signal: controller.signal,
                redirect: 'error',
            });
            const text = await response.text();
            let parsed: unknown = null;
            try {
                parsed = text ? JSON.parse(text) : null;
            } catch {
                parsed = null;
            }
            return { status: response.status, body: parsed };
        } catch (err) {
            const timedOut = controller.signal.aborted;
            throw new ApprovalsClientError(
                timedOut ? 'timeout' : 'network',
                timedOut
                    ? 'approvals request timed out'
                    : `approvals request failed: ${err instanceof Error ? err.name : 'error'}`,
            );
        } finally {
            clearTimeout(timer);
        }
    }
}
