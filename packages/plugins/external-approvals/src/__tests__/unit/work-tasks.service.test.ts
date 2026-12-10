import { createServer } from 'http';
import type { IncomingMessage, Server, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import type { RequestContext } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ApprovalsClient } from '../../approvals.client';
import { WorkTasksService } from '../../work-tasks/work-tasks.service';
import type { ExternalApprovalsOptions } from '../../types';

const KEY = 'work-tasks-test-key';
const ctx = {} as RequestContext;

let server: Server;
let baseUrl: string;
let seen: { url: string; headers: IncomingMessage['headers'] }[];
let reply: { status: number; body?: unknown };

function service(erpId: string | null, options: Partial<ExternalApprovalsOptions> = {}) {
    const full: ExternalApprovalsOptions = {
        instanceType: 'central',
        baseUrl,
        apiKey: KEY,
        requestTimeoutMs: 500,
        ...options,
    };
    const scope = { getActorErpId: async () => erpId };
    return new WorkTasksService(new ApprovalsClient(full), scope as never, full);
}

beforeEach(async () => {
    seen = [];
    reply = { status: 200, body: { items: [], nextCursor: null } };
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        seen.push({ url: req.url ?? '', headers: req.headers });
        res.writeHead(reply.status, { 'Content-Type': 'application/json' });
        res.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>(r => server.close(() => r()));
});

describe('WorkTasksService', () => {
    it("sends the key and only the signed-in user's own employee id", async () => {
        await service('emp-1').mine(ctx, { scope: 'mine', size: 500 });
        const url = new URL(seen[0].url, baseUrl);
        expect(url.pathname).toBe('/api/v1/integration/tasks');
        expect(seen[0].headers['x-api-key']).toBe(KEY);
        expect(seen[0].headers.authorization).toBeUndefined();
        expect(url.searchParams.getAll('employeeId')).toEqual(['emp-1']);
        expect(url.searchParams.get('size')).toBe('100');
        expect(url.searchParams.get('scope')).toBe('mine');
        expect(url.searchParams.get('state')).toBe('open');
        expect(url.searchParams.has('source')).toBe(false);
    });

    it('does not read a person from the arguments', async () => {
        await service('emp-2').mine(ctx, {
            scope: 'initiated',
            employeeId: 'someone-else',
        } as never);
        expect(new URL(seen[0].url, baseUrl).searchParams.getAll('employeeId')).toEqual(['emp-2']);
    });

    it('returns an empty list and sends nothing for a user without an employee id', async () => {
        const page = await service(null).mine(ctx, { scope: 'mine' });
        expect(page).toEqual({ available: true, items: [], nextCursor: null });
        expect(seen).toEqual([]);
    });

    it('shows an empty list when Work does not know the employee (404)', async () => {
        reply = { status: 404, body: { message: 'employeeId is not a known employee' } };
        const page = await service('gone').mine(ctx, { scope: 'mine' });
        expect(page).toEqual({ available: true, items: [], nextCursor: null });
    });

    it('treats a 404 without the unknown-employee text (endpoint missing) as unavailable', async () => {
        reply = { status: 404, body: { message: 'Not Found' } };
        await expect(service('e').mine(ctx, { scope: 'mine' })).rejects.toMatchObject({
            kind: 'unavailable',
        });
    });

    it('is unavailable and sends nothing when the service is not configured', async () => {
        const page = await service('emp-1', { baseUrl: undefined }).mine(ctx, { scope: 'mine' });
        expect(page.available).toBe(false);
        expect(seen).toEqual([]);
    });

    it('rejects an unknown scope or state before any call', async () => {
        await expect(service('e').mine(ctx, { scope: 'all' })).rejects.toThrow();
        await expect(service('e').mine(ctx, { scope: 'mine', state: 'x' })).rejects.toThrow();
        expect(seen).toEqual([]);
    });

    it('maps the body and builds the card link on the server', async () => {
        reply = {
            status: 200,
            body: {
                items: [
                    {
                        approvalId: 'a1',
                        title: 'T',
                        approvalType: 'credit.limit-exceeded',
                        overdue: true,
                    },
                ],
                nextCursor: 'c2',
            },
        };
        const page = await service('e').mine(ctx, { scope: 'mine', cursor: 'c1', q: 'x' });
        expect(page.nextCursor).toBe('c2');
        expect(page.items[0]).toMatchObject({
            approvalId: 'a1',
            taskId: 'a1',
            overdue: true,
            cardUrl: `${baseUrl}/approvals/a1`,
        });
        const params = new URL(seen[0].url, baseUrl).searchParams;
        expect([params.get('cursor'), params.get('q')]).toEqual(['c1', 'x']);
    });

    it.each([
        [401, 'key-refused'],
        [403, 'key-refused'],
        [429, 'rate-limited'],
        [500, 'unavailable'],
    ])('maps %i to %s', async (status, kind) => {
        reply = { status, body: { message: 'no' } };
        await expect(service('e').mine(ctx, { scope: 'mine' })).rejects.toMatchObject({ kind });
    });
});
