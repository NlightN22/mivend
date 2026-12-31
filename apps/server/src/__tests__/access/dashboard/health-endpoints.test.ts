import { describe, expect, it, inject } from 'vitest';

// Real server, real database: both probes answer 200 without a session (balancers carry no credentials).
describe('health endpoints on a running server', () => {
    const base = (): string => inject('accessBaseUrl');

    it('live answers 200 without a session', async () => {
        const res = await fetch(`${base()}/health/live`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ status: 'ok' });
    });

    it('ready answers 200 while the database is up', async () => {
        const res = await fetch(`${base()}/health/ready`);
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('no-store');
    });

    it('does not expose the infrastructure: the body is only a status word', async () => {
        const body = (await (await fetch(`${base()}/health/ready`)).json()) as object;
        expect(Object.keys(body)).toEqual(['status']);
    });
});
