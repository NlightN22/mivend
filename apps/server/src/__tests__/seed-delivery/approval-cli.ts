import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { Client } from 'pg';
import { VendurePlugin, bootstrapWorker, type SchedulerStrategy } from '@vendure/core';

import { localContourEnv, serverEnv } from '../e2e-stack/stack-env';
import { testDbConnection } from '../access/harness/test-database';

interface Request {
    database: string;
    grants: { justification: string; percent: number; outcome: 'approved' | 'rejected' }[];
}

const idle: SchedulerStrategy = {
    executeTask: () => () => undefined,
    getTasks: async () => [],
    getTask: async () => undefined,
    triggerTask: async () => undefined,
    updateTask: async () => {
        throw new Error('This process runs no scheduled tasks');
    },
};

@VendurePlugin({
    configuration: c => {
        c.schedulerOptions.schedulerStrategy = idle;
        return c;
    },
})
class IdleSchedulerPlugin {}

// Feeds the approvals service's own result handler what the Work service's approval.completed event would carry; the local contour has no Kafka.
async function main(): Promise<void> {
    const request = JSON.parse(readFileSync(0, 'utf8')) as Request;
    const base = localContourEnv();
    Object.assign(
        process.env,
        serverEnv(base, request.database, process.env.RABBITMQ_URL ?? base.RABBITMQ_URL ?? ''),
    );
    const { config } = await import('../../vendure-config');
    const { ApprovalResultService } = await import('@mivend/plugin-external-approvals');
    const client = new Client({ ...testDbConnection(), database: request.database });
    await client.connect();
    const worker = await bootstrapWorker({
        ...config,
        plugins: [...(config.plugins ?? []), IdleSchedulerPlugin],
    });
    try {
        const service = worker.app.get(ApprovalResultService, { strict: false });
        for (const grant of request.grants) {
            const { rows } = await client.query<{
                documentUuid: string;
                documentVersion: number;
                idempotencyKey: string;
            }>(
                `SELECT COALESCE(g."documentKey", g."documentUuid") AS "documentUuid", g."documentVersion", g."idempotencyKey"
                   FROM external_grant_approval_request g
                   JOIN discount_grant_request r ON r.id = g."grantRequestId"
                  WHERE r.payload->>'justification' = $1 AND (r.payload->>'percent')::numeric = $2 AND g.status <> 'completed'
                  ORDER BY g.id DESC LIMIT 1`,
                [grant.justification, grant.percent],
            );
            if (rows.length === 0)
                throw new Error(`No open grant request for "${grant.justification}"`);
            const event = {
                eventId: randomUUID(),
                eventType: 'approval.completed',
                schemaVersion: 1,
                occurredAt: new Date().toISOString(),
                correlationId: randomUUID(),
                causationId: rows[0].idempotencyKey,
                entityId: rows[0].documentUuid,
                entityVersion: rows[0].documentVersion,
                payload: {
                    approvalId: randomUUID(),
                    requestId: randomUUID(),
                    outcome: grant.outcome,
                    decisions: [
                        {
                            step: 'seed',
                            userId: 'seed-approver',
                            action: grant.outcome === 'approved' ? 'approve' : 'reject',
                            decidedAt: new Date().toISOString(),
                        },
                    ],
                },
            };
            const outcome = await service.handle({
                value: JSON.stringify(event),
                key: null,
                partition: 0,
                offset: '0',
            });
            if (outcome !== 'applied')
                throw new Error(`Grant "${grant.justification}": ${outcome}`);
        }
    } finally {
        await client.end();
        await worker.app.close();
    }
}

main().then(
    () => process.exit(0),
    error => {
        console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
        process.exit(1);
    },
);
