import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

import { testDbConnection } from '../harness/test-database';
import { ORDERS, type OrderKey } from './fixture-plan';

// Requests are created by a sender task and a result consumer, so they are inserted directly; throwaway access DB only.
export async function seedExternalApprovals(
    database: string,
    orders: Record<OrderKey, { id: string; code: string }>,
): Promise<void> {
    const client = new Client({ ...testDbConnection(), database });
    await client.connect();
    try {
        for (const o of ORDERS)
            await client.query(
                `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version,
                    "bodyHash", "requestBody", "idempotencyKey", number, status, "approvalId")
                 VALUES ($1, $2, $3, 'credit.limit-exceeded', 1, 'access', '{}', $4, $5, 'accepted', $6)`,
                [
                    randomUUID(),
                    orders[o.key].id,
                    randomUUID(),
                    randomUUID(),
                    `access-${o.key}`,
                    `access-approval-${o.key}`,
                ],
            );
    } finally {
        await client.end();
    }
}
