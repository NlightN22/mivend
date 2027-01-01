import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';

import { OPEN_GRANT_REQUEST_SQL } from './open-grant-request.sql';
import { withApprovalWorker } from './approval-worker';

interface Request {
    database: string;
    grants: { justification: string; percent: number; outcome: 'approved' | 'rejected' }[];
}

// Feeds the approvals service's own result handler what the Work service's approval.completed event would carry; the local contour has no Kafka.
async function main(): Promise<void> {
    const request = JSON.parse(readFileSync(0, 'utf8')) as Request;
    await withApprovalWorker(request.database, async (service, client) => {
        for (const grant of request.grants) {
            const { rows } = await client.query<{
                documentUuid: string;
                documentVersion: number;
                idempotencyKey: string;
            }>(OPEN_GRANT_REQUEST_SQL, [grant.justification, grant.percent]);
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
    });
}

main().then(
    () => process.exit(0),
    error => {
        console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
        process.exit(1);
    },
);
