import { Inject, Injectable } from '@nestjs/common';
import { readFile } from 'fs/promises';

import { ApprovalsClientError } from './approvals-errors';
import {
    actionTaskViolations,
    approvalBodyViolations,
    contractRejection,
} from './request-contract/request-contract';
import { DEFAULT_REQUEST_TIMEOUT_MS, EXTERNAL_APPROVALS_OPTIONS } from './types';
import type { ExternalApprovalsOptions } from './types';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

export interface ApprovalsHttpResponse {
    status: number;
    body: unknown;
}

// A body known to break the contract is never sent: it ends as the same failed request the service's 400 would.
function rejectedBeforeSending(violations: string[]): ApprovalsHttpResponse | null {
    return violations.length > 0
        ? { status: 400, body: { message: contractRejection(violations) } }
        : null;
}

// One attempt per call; the outbox row is the retry. A redirect is an error so the key never follows it.
@Injectable()
export class ApprovalsClient {
    constructor(
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async createApproval(body: unknown, idempotencyKey: string): Promise<ApprovalsHttpResponse> {
        const rejected = rejectedBeforeSending(approvalBodyViolations(body));
        if (rejected) return rejected;
        const url = this.endpoint('/api/v1/approvals');
        return this.post(url, body, idempotencyKey, await this.readApiKey());
    }

    async createActionTask(body: unknown, idempotencyKey: string): Promise<ApprovalsHttpResponse> {
        const rejected = rejectedBeforeSending(actionTaskViolations(body));
        if (rejected) return rejected;
        const url = this.endpoint('/api/v1/action-tasks');
        return this.post(url, body, idempotencyKey, await this.readApiKey());
    }

    isConfigured(): boolean {
        const { baseUrl, apiKey, apiKeyFile } = this.options;
        return Boolean(baseUrl && (apiKey?.trim() || apiKeyFile));
    }

    async listTasks(params: Record<string, string>): Promise<ApprovalsHttpResponse> {
        const url = this.endpoint('/api/v1/integration/tasks');
        for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
        return this.send(url, { method: 'GET' }, await this.readApiKey());
    }

    private endpoint(path: string): URL {
        const { baseUrl } = this.options;
        if (!baseUrl) {
            throw new ApprovalsClientError(
                'not-configured',
                'external approvals base URL is not configured',
            );
        }
        const url = new URL(path, baseUrl);
        if (url.protocol !== 'https:' && !LOOPBACK_HOSTS.has(url.hostname)) {
            throw new ApprovalsClientError(
                'not-configured',
                'external approvals base URL must use https',
            );
        }
        return url;
    }

    async cancelApproval(
        approvalId: string,
        reason: string,
        idempotencyKey: string,
    ): Promise<ApprovalsHttpResponse> {
        const url = this.endpoint(`/api/v1/approvals/${encodeURIComponent(approvalId)}/cancel`);
        return this.post(url, { reason }, idempotencyKey, await this.readApiKey());
    }

    private async readApiKey(): Promise<string> {
        const { apiKey, apiKeyFile } = this.options;
        let key = apiKey?.trim();
        if (!key && apiKeyFile) {
            try {
                key = (await readFile(apiKeyFile, 'utf8')).trim();
            } catch {
                throw new ApprovalsClientError('not-configured', 'API key file cannot be read');
            }
        }
        if (!key) {
            throw new ApprovalsClientError(
                'not-configured',
                'external approvals API key is not set',
            );
        }
        return key;
    }

    private post(
        url: URL,
        body: unknown,
        idempotencyKey: string,
        apiKey: string,
    ): Promise<ApprovalsHttpResponse> {
        return this.send(
            url,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
                body: JSON.stringify(body),
            },
            apiKey,
        );
    }

    private async send(
        url: URL,
        init: { method: string; headers?: Record<string, string>; body?: string },
        apiKey: string,
    ): Promise<ApprovalsHttpResponse> {
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS,
        );
        try {
            const response = await fetch(url, {
                ...init,
                headers: { ...init.headers, 'X-Api-Key': apiKey },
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
