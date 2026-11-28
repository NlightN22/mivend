import { createServer } from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ApprovalsClient } from '../../approvals.client';
import { buildCreditRequestBody } from '../../credit-request-body';
import { stateAfter } from '../../order-approval-state';
import type { ApprovalState } from '../../approval-state';
import type { ClaimedRequest, OutcomePlan } from '../../outcome-plan';
import { RequestSenderService } from '../../request-sender.service';
import { TokenProvider } from '../../token-provider';
import type { ExternalApprovalsOptions } from '../../types';
import { bodyOptions, creditFacts } from '../fixtures/credit-facts';

const approvalId = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

interface Row extends ClaimedRequest {
    status: string;
    httpStatus: number | null;
    lastError: string | null;
    approvalId: string | null;
    nextRetryAt: Date | null;
}

class FakeOutbox {
    order: { state: ApprovalState; reason: string | null; detail?: string | null } = {
        state: 'AWAITING_APPROVAL',
        reason: null,
    };
    constructor(public rows: Row[]) {}
    async claimDue(): Promise<ClaimedRequest[]> {
        const due = this.rows.filter(r => r.status === 'queued');
        due.forEach(r => (r.status = 'sent'));
        return due;
    }
    async record(_ctx: unknown, claimed: ClaimedRequest, plan: OutcomePlan): Promise<void> {
        const row = this.rows.find(r => r.id === claimed.id)!;
        Object.assign(row, {
            status: plan.status,
            httpStatus: plan.httpStatus,
            lastError: plan.lastError,
            retryCount: plan.retryCount,
            firstFailedAt: plan.firstFailedAt,
            nextRetryAt: plan.nextRetryAt,
            approvalId: plan.approvalId ?? row.approvalId,
        });
        if (plan.orderEvent && this.order.state === 'AWAITING_APPROVAL') {
            this.order = {
                state: stateAfter(this.order.state, plan.orderEvent),
                reason: plan.orderReason,
                detail: plan.orderDetail,
            };
        }
    }
}

type Reply = { status: number; body?: unknown; delayMs?: number };
let server: Server;
let baseUrl: string;
let replies: Reply[];
let received: Array<{ headers: IncomingMessage['headers']; body: string }>;
let tokenRequests: number;

function newRow(): Row {
    return {
        id: 1,
        orderId: 7,
        orderUuid: creditFacts.orderUuid,
        idempotencyKey: '11111111-1111-4111-8111-111111111111',
        requestBody: buildCreditRequestBody(creditFacts, 1, bodyOptions) as never,
        retryCount: 0,
        firstFailedAt: null,
        status: 'queued',
        httpStatus: null,
        lastError: null,
        approvalId: null,
        nextRetryAt: null,
    };
}

function build(
    options: Partial<ExternalApprovalsOptions>,
    outbox: FakeOutbox,
): RequestSenderService {
    const full: ExternalApprovalsOptions = { instanceType: 'central', ...options };
    const client = new ApprovalsClient(full, new TokenProvider(full));
    const contexts = { create: async () => ({}) };
    return new RequestSenderService(client, outbox as never, contexts as never);
}

beforeEach(async () => {
    replies = [];
    received = [];
    tokenRequests = 0;
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        let body = '';
        req.on('data', c => (body += c));
        req.on('end', () => {
            if (req.url === '/token') {
                tokenRequests += 1;
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ access_token: `t${tokenRequests}`, expires_in: 300 }));
                return;
            }
            received.push({ headers: req.headers, body });
            const reply = replies.shift() ?? { status: 500 };
            setTimeout(() => {
                res.writeHead(reply.status, { 'Content-Type': 'application/json' });
                res.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
            }, reply.delayMs ?? 0);
        });
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
});

const configured = (): Partial<ExternalApprovalsOptions> => ({
    baseUrl,
    tokenUrl: `${baseUrl}/token`,
    clientId: 'client-1',
    clientSecret: 'secret-1',
    requestTimeoutMs: 300,
});

describe('request sender against a stub service', () => {
    it('201 in-progress: accepted, order keeps waiting, key and bearer are sent', async () => {
        const outbox = new FakeOutbox([newRow()]);
        replies = [{ status: 201, body: { approvalId, state: 'in-progress' } }];
        await build(configured(), outbox).processDue();
        expect(outbox.rows[0]).toMatchObject({ status: 'accepted', approvalId });
        expect(outbox.order.state).toBe('AWAITING_APPROVAL');
        expect(received[0].headers['idempotency-key']).toBe('11111111-1111-4111-8111-111111111111');
        expect(received[0].headers.authorization).toBe('Bearer t1');
    });

    it('201 not-required: the order goes back to NOT_REQUIRED', async () => {
        const outbox = new FakeOutbox([newRow()]);
        replies = [{ status: 201, body: { approvalId, state: 'not-required' } }];
        await build(configured(), outbox).processDue();
        expect(outbox.rows[0].status).toBe('not-required');
        expect(outbox.order.state).toBe('NOT_REQUIRED');
    });

    it('200 replay counts as the original success', async () => {
        const outbox = new FakeOutbox([newRow()]);
        replies = [{ status: 200, body: { approvalId, state: 'in-progress' } }];
        await build(configured(), outbox).processDue();
        expect(outbox.rows[0]).toMatchObject({ status: 'accepted', approvalId });
    });

    it.each([400, 409])(
        '%i is terminal: failed row and a manager decision with a reason',
        async status => {
            const outbox = new FakeOutbox([newRow()]);
            replies = [{ status, body: { message: 'rejected by contract' } }];
            await build(configured(), outbox).processDue();
            expect(outbox.rows[0]).toMatchObject({ status: 'failed', httpStatus: status });
            expect(outbox.rows[0].lastError).toContain('rejected by contract');
            expect(outbox.order).toMatchObject({ state: 'NEEDS_MANAGER_DECISION' });
            expect(outbox.order.reason).toBe('REQUEST_FAILED');
            expect(outbox.order.detail).toBe(`HTTP ${status}`);
        },
    );

    it('503 then 201: retried with byte-identical body and the same key', async () => {
        const outbox = new FakeOutbox([newRow()]);
        const sender = build(configured(), outbox);
        replies = [{ status: 503 }, { status: 201, body: { approvalId, state: 'in-progress' } }];
        await sender.processDue();
        expect(outbox.rows[0]).toMatchObject({ status: 'queued', retryCount: 1, httpStatus: 503 });
        expect(outbox.rows[0].nextRetryAt!.getTime()).toBeGreaterThan(Date.now());
        expect(outbox.order.state).toBe('AWAITING_APPROVAL');
        await sender.processDue();
        expect(outbox.rows[0].status).toBe('accepted');
        expect(received).toHaveLength(2);
        expect(received[1].body).toBe(received[0].body);
        expect(received[1].headers['idempotency-key']).toBe(received[0].headers['idempotency-key']);
    });

    it('a timeout is retried, not failed', async () => {
        const outbox = new FakeOutbox([newRow()]);
        replies = [{ status: 201, body: { approvalId, state: 'in-progress' }, delayMs: 1000 }];
        await build(configured(), outbox).processDue();
        expect(outbox.rows[0]).toMatchObject({ status: 'queued', retryCount: 1 });
        expect(outbox.rows[0].lastError).toContain('timeout');
    });

    it('a missing configuration is retried and visible, and checkout state is untouched', async () => {
        const outbox = new FakeOutbox([newRow()]);
        await build({ instanceType: 'central' }, outbox).processDue();
        expect(outbox.rows[0]).toMatchObject({ status: 'queued', retryCount: 1 });
        expect(outbox.rows[0].lastError).toContain('not-configured');
        expect(received).toHaveLength(0);
        expect(outbox.order.state).toBe('AWAITING_APPROVAL');
    });

    it('401 refreshes the token once and retries the call', async () => {
        const outbox = new FakeOutbox([newRow()]);
        replies = [{ status: 401 }, { status: 201, body: { approvalId, state: 'in-progress' } }];
        await build(configured(), outbox).processDue();
        expect(tokenRequests).toBe(2);
        expect(received[1].headers.authorization).toBe('Bearer t2');
        expect(outbox.rows[0].status).toBe('accepted');
    });
});
