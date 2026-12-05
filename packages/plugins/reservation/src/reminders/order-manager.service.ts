import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

// The order's manager is the assigned manager of the order's counterparty (an administrator).
export const ORDER_MANAGER_JOIN = `
    LEFT JOIN counterparty c ON c.id::text = o."customFieldsCounterpartyid"::text
    LEFT JOIN administrator a ON a.id::text = c."assignedManagerId" AND a."deletedAt" IS NULL`;

@Injectable()
export class OrderManagerService {
    constructor(private connection: TransactionalConnection) {}

    async managerOf(ctx: RequestContext, orderId: string): Promise<string | null> {
        const rows = await ctxQueryBounded<{ id: string | null }>(
            this.connection,
            ctx,
            `SELECT a.id::text AS id FROM "order" o ${ORDER_MANAGER_JOIN} WHERE o.id::text = $1`,
            [orderId],
            1,
        );
        return rows[0]?.id ?? null;
    }
}
