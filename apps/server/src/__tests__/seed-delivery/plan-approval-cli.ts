import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';

import { withApprovalWorker } from './approval-worker';

interface Request {
    database?: string;
    versionIds: number[];
    outcome: 'approved' | 'rejected';
}

interface OpenPartRequest {
    documentUuid: string;
    documentVersion: number;
    idempotencyKey: string;
}

const OPEN_PART_REQUESTS_SQL = `SELECT "documentUuid"::text AS "documentUuid", "documentVersion", "idempotencyKey"::text AS "idempotencyKey"
   FROM external_plan_approval_request
  WHERE "versionId" = ANY($1::int[]) AND "partId" IS NOT NULL AND status <> 'completed'
  ORDER BY id`;

// Feeds the approvals service's own result handler what the Work service's approval.completed event carries for every open part request of the versions.
async function main(): Promise<void> {
    const request = JSON.parse(readFileSync(0, 'utf8')) as Request;
    const database = request.database ?? process.env.E2E_DB_NAME;
    if (!database) throw new Error('No database named: pass "database" or set E2E_DB_NAME');
    await withApprovalWorker(database, async (service, client) => {
        const { rows } = await client.query<OpenPartRequest>(OPEN_PART_REQUESTS_SQL, [
            request.versionIds,
        ]);
        let stale = 0;
        let notWaiting = 0;
        const reasons: string[] = [];
        const waiting: string[] = [];
        for (const row of rows) {
            const approved = request.outcome === 'approved';
            const event = {
                eventId: randomUUID(),
                eventType: 'approval.completed',
                schemaVersion: 1,
                occurredAt: new Date().toISOString(),
                correlationId: randomUUID(),
                causationId: row.idempotencyKey,
                entityId: row.documentUuid,
                entityVersion: row.documentVersion,
                payload: {
                    approvalId: randomUUID(),
                    requestId: randomUUID(),
                    outcome: request.outcome,
                    decisions: [
                        {
                            step: 'e2e',
                            userId: 'e2e-approver',
                            action: approved ? 'approve' : 'reject',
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
            if (outcome === 'stale') {
                stale += 1;
                const [why] = (
                    await client.query<{ lastError: string | null }>(
                        `SELECT "lastError" FROM external_plan_approval_request WHERE "idempotencyKey"::text = $1`,
                        [row.idempotencyKey],
                    )
                ).rows;
                const reason = why?.lastError ?? 'no reason stored';
                // The part is no longer waiting for a decision; the spec's final checks read every part's state.
                if (reason.endsWith('not-submitted')) {
                    notWaiting += 1;
                    const [part] = (
                        await client.query<{ id: number; status: string; revision: number }>(
                            `SELECT p.id, p.status, p.revision FROM sales_plan_part p JOIN external_plan_approval_request r ON r."partId" = p.id WHERE r."idempotencyKey"::text = $1`,
                            [row.idempotencyKey],
                        )
                    ).rows;
                    waiting.push(
                        `part ${part?.id} ${part?.status} rev ${part?.revision} v${row.documentVersion}`,
                    );
                } else reasons.push(reason);
            } else if (outcome !== 'applied')
                throw new Error(`Part request ${row.documentUuid}: ${outcome}`);
        }
        console.log(
            JSON.stringify({ settled: rows.length - stale + notWaiting, stale, reasons, waiting }),
        );
    });
}

main().then(
    () => process.exit(0),
    error => {
        console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
        process.exit(1);
    },
);
