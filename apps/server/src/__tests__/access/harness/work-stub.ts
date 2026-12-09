import { createServer } from 'http';
import type { AddressInfo } from 'net';

export interface WorkStub {
    url: string;
    stop: () => Promise<void>;
}

// A stand-in for the approvals service: the integration tasks read echoes the employee id it was asked for; every other path answers 503.
export async function startWorkStub(apiKey: string): Promise<WorkStub> {
    const calls: string[] = [];
    const server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://stub');
        const send = (status: number, body: unknown): void => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(body));
        };
        if (url.pathname === '/__calls') {
            if (req.method === 'DELETE') calls.length = 0;
            return send(200, calls);
        }
        if (url.pathname !== '/api/v1/integration/tasks' || req.method !== 'GET')
            return send(503, {});
        const key = req.headers['x-api-key'];
        if (!key) return send(401, {});
        if (key !== apiKey) return send(403, {});
        const employeeId = url.searchParams.get('employeeId') ?? '';
        calls.push(employeeId);
        send(200, {
            items: [
                {
                    approvalId: `approval-of-${employeeId}`,
                    taskId: `task-of-${employeeId}`,
                    title: 'Stub approval',
                    approvalType: 'credit.limit-exceeded',
                    source: 'mivend',
                    initiatorId: employeeId,
                    overdue: false,
                },
            ],
            nextCursor: null,
        });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    return {
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        stop: () =>
            new Promise<void>(
                resolve => (server.closeAllConnections(), server.close(() => resolve())),
            ),
    };
}
