import { describe, expect, it, vi } from 'vitest';

import { createHealthMiddleware } from '../../health/health.middleware';
import { ReadinessProbe } from '../../health/readiness-probe';

function call(
    handler: ReturnType<typeof createHealthMiddleware>,
    path: string,
    method = 'GET',
): Promise<{ res: { statusCode: number; headers: Record<string, string> }; next: () => void }> {
    const res = {
        statusCode: 0,
        body: undefined as unknown,
        headers: {} as Record<string, string>,
        setHeader(k: string, v: string) {
            this.headers[k] = v;
        },
        status(code: number) {
            this.statusCode = code;
            return this;
        },
        json(b: unknown) {
            this.body = b;
        },
    };
    const next = vi.fn();
    return handler({ originalUrl: path, method }, res, next).then(() => ({
        res,
        next,
    }));
}

const down = { query: () => Promise.reject(new Error('connection refused')) };
const up = { query: () => Promise.resolve([{ '?column?': 1 }]) };

describe('health endpoints', () => {
    it('live stays 200 and never queries the database', async () => {
        const query = vi.fn(down.query);
        const { res } = await call(
            createHealthMiddleware(new ReadinessProbe({ query })),
            '/health/live',
        );
        expect(res.statusCode).toBe(200);
        expect(query).not.toHaveBeenCalled();
    });

    it('ready is 200 while the database answers', async () => {
        const { res } = await call(createHealthMiddleware(new ReadinessProbe(up)), '/health/ready');
        expect(res.statusCode).toBe(200);
        expect(res.headers['Cache-Control']).toBe('no-store');
    });

    it('ready is 503 when the database is unreachable, live still 200', async () => {
        const handler = createHealthMiddleware(new ReadinessProbe(down));
        expect((await call(handler, '/health/ready')).res.statusCode).toBe(503);
        expect((await call(handler, '/health/live')).res.statusCode).toBe(200);
    });

    it('ready is 503 when the database hangs past the timeout', async () => {
        const hang = { query: () => new Promise<never>(() => undefined) };
        const probe = new ReadinessProbe(hang, 20);
        expect(await probe.isReady()).toBe(false);
    });

    it('caches the result for a few seconds and re-probes after', async () => {
        let t = 0;
        const query = vi.fn(up.query);
        const probe = new ReadinessProbe({ query }, 2000, 3000, () => t);
        await probe.isReady();
        t = 2999;
        await probe.isReady();
        expect(query).toHaveBeenCalledTimes(1);
        t = 3001;
        await probe.isReady();
        expect(query).toHaveBeenCalledTimes(2);
    });

    it('concurrent checks share one probe', async () => {
        const query = vi.fn(up.query);
        const probe = new ReadinessProbe({ query });
        await Promise.all([probe.isReady(), probe.isReady(), probe.isReady()]);
        expect(query).toHaveBeenCalledTimes(1);
    });

    it('recovers once the database is back', async () => {
        let t = 0;
        let ok = false;
        const probe = new ReadinessProbe(
            { query: () => (ok ? Promise.resolve() : Promise.reject(new Error('x'))) },
            2000,
            3000,
            () => t,
        );
        expect(await probe.isReady()).toBe(false);
        ok = true;
        t = 3001;
        expect(await probe.isReady()).toBe(true);
    });

    it('matches with a query string and a trailing slash', async () => {
        const handler = createHealthMiddleware(new ReadinessProbe(up));
        expect((await call(handler, '/health/live?x=1')).res.statusCode).toBe(200);
        expect((await call(handler, '/health/ready/')).res.statusCode).toBe(200);
    });

    it('passes other paths and methods through', async () => {
        const handler = createHealthMiddleware(new ReadinessProbe(up));
        expect((await call(handler, '/health')).next).toHaveBeenCalled();
        expect((await call(handler, '/health/live', 'POST')).next).toHaveBeenCalled();
    });
});
