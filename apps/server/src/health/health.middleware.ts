import type { ReadinessProbe } from './readiness-probe';

interface HealthRequest {
    path: string;
    method: string;
}

interface HealthResponse {
    setHeader(name: string, value: string): unknown;
    status(code: number): { json(body: unknown): unknown };
}

// `live` never touches the database, so a database outage cannot restart every instance.
export function createHealthMiddleware(probe: ReadinessProbe) {
    return async (req: HealthRequest, res: HealthResponse, next: () => void): Promise<void> => {
        const path = req.path.replace(/\/+$/, '');
        if (
            (req.method !== 'GET' && req.method !== 'HEAD') ||
            !/\/health\/(live|ready)$/.test(path)
        ) {
            next();
            return;
        }
        res.setHeader('Cache-Control', 'no-store');
        if (path.endsWith('/live')) {
            res.status(200).json({ status: 'ok' });
            return;
        }
        const ready = await probe.isReady();
        res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
    };
}
