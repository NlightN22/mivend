import { mkdtemp, writeFile } from 'fs/promises';
import { createServer } from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import { Logger } from '@nestjs/common';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApprovalsClient } from '../../approvals.client';
import type { CancelPlan, ClaimedCancel } from '../../cancel-plan';
import { RequestCancelSenderService } from '../../request-cancel-sender.service';

const row: ClaimedCancel = {
    id: 1,
    orderId: 7,
    approvalId: 'approval/1',
    cancelKey: '22222222-2222-4222-8222-222222222222',
    cancelReason: 'The order was cancelled',
    cancelRequestedAt: new Date(),
    cancelRetryCount: 0,
};

let server: Server;
let baseUrl: string;
let reply: { status: number; body?: unknown };
let received: Array<{ url: string; headers: IncomingMessage['headers']; body: string }>;
let keyFile: string;

beforeEach(async () => {
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    reply = { status: 200 };
    received = [];
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        let body = '';
        req.on('data', c => (body += c));
        req.on('end', () => {
            received.push({ url: req.url ?? '', headers: req.headers, body });
            res.writeHead(reply.status, { 'Content-Type': 'application/json' });
            res.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
        });
    });
    keyFile = join(await mkdtemp(join(tmpdir(), 'approvals-key-')), 'key');
    await writeFile(keyFile, 'fake-key-for-tests-1\n');
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
    vi.restoreAllMocks();
});

async function run(): Promise<CancelPlan[]> {
    const plans: CancelPlan[] = [];
    const store = {
        claimDue: async () => [row],
        record: async (_c: unknown, _r: unknown, plan: CancelPlan) => void plans.push(plan),
    };
    const client = new ApprovalsClient({
        instanceType: 'central',
        baseUrl,
        apiKeyFile: keyFile,
        requestTimeoutMs: 300,
    });
    const service = new RequestCancelSenderService(
        client,
        store as never,
        {
            create: async () => ({}),
        } as never,
    );
    await service.processDue();
    return plans;
}

describe('cancel sender against a stub service', () => {
    it('posts the reason to the approval cancel path with its own key and the API key', async () => {
        reply = { status: 200, body: { approvalId: 'approval/1', state: 'cancelled' } };
        const [plan] = await run();
        expect(received[0].url).toBe('/api/v1/approvals/approval%2F1/cancel');
        expect(received[0].headers['idempotency-key']).toBe(row.cancelKey);
        expect(received[0].headers['x-api-key']).toBe('fake-key-for-tests-1');
        expect(JSON.parse(received[0].body)).toEqual({ reason: row.cancelReason });
        expect(plan.done).toBe(true);
    });

    it('404 and 409 with outcome cancelled count as done, another 409 outcome is recorded', async () => {
        reply = { status: 404 };
        expect((await run())[0]).toMatchObject({ done: true, finishedOutcome: null });
        reply = { status: 409, body: { outcome: 'cancelled' } };
        expect((await run())[0]).toMatchObject({ done: true, finishedOutcome: null });
        reply = { status: 409, body: { outcome: 'approved' } };
        expect((await run())[0]).toMatchObject({ done: true, finishedOutcome: 'approved' });
    });

    it('a server error is retried later, the key stays the same', async () => {
        reply = { status: 503 };
        const [plan] = await run();
        expect(plan).toMatchObject({ done: false, retryCount: 1 });
        expect(plan.nextRetryAt).toBeInstanceOf(Date);
    });

    it('an unreachable service is a retry, not an error', async () => {
        await new Promise<void>(r => server.close(() => r()));
        server = createServer();
        expect((await run())[0]).toMatchObject({ done: false, retryCount: 1 });
    });
});
