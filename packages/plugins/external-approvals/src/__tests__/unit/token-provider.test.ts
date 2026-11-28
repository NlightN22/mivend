import { createServer } from 'http';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApprovalsClientError } from '../../approvals-errors';
import { TokenProvider } from '../../token-provider';

let server: Server | undefined;
let issued = 0;
let seenBodies: string[] = [];

async function start(status = 200, expiresIn = 300): Promise<string> {
    issued = 0;
    seenBodies = [];
    server = createServer((req, res) => {
        let data = '';
        req.on('data', c => (data += c));
        req.on('end', () => {
            seenBodies.push(data);
            issued += 1;
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ access_token: `token-${issued}`, expires_in: expiresIn }));
        });
    });
    await new Promise<void>(r => server!.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/token`;
}

afterEach(async () => {
    await new Promise<void>(r => (server ? server.close(() => r()) : r()));
    server = undefined;
    vi.restoreAllMocks();
});

describe('TokenProvider', () => {
    it('caches until expiry minus the margin, then refreshes', async () => {
        const tokenUrl = await start(200, 100);
        let t = 0;
        const tokens = new TokenProvider(
            { instanceType: 'central', tokenUrl, clientId: 'c', clientSecret: 's' },
            () => t,
        );
        expect(await tokens.getToken()).toBe('token-1');
        t = 69_000;
        expect(await tokens.getToken()).toBe('token-1');
        t = 71_000;
        expect(await tokens.getToken()).toBe('token-2');
    });

    it('forces a refresh on request', async () => {
        const tokenUrl = await start();
        const tokens = new TokenProvider({
            instanceType: 'central',
            tokenUrl,
            clientId: 'c',
            clientSecret: 's',
        });
        await tokens.getToken();
        expect(await tokens.getToken(true)).toBe('token-2');
        expect(seenBodies[0]).toContain('grant_type=client_credentials');
    });

    it('fails as not configured without a secret', async () => {
        const tokens = new TokenProvider({
            instanceType: 'central',
            tokenUrl: 'https://auth.example.com/t',
            clientId: 'c',
        });
        await expect(tokens.getToken()).rejects.toMatchObject({ kind: 'not-configured' });
    });

    it('never puts the secret or token into errors', async () => {
        const tokenUrl = await start(500);
        const tokens = new TokenProvider({
            instanceType: 'central',
            tokenUrl,
            clientId: 'c',
            clientSecret: 'super-secret',
        });
        const error = await tokens.getToken().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApprovalsClientError);
        expect(String((error as Error).message)).not.toContain('super-secret');
    });
});
