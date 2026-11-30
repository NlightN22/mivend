import { Injectable } from '@nestjs/common';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, isNewerVersion, lockAggregates, withAggregateLock } from 'shared';

export type OrderEventStream = 'order-changed' | 'order-state';

const COLUMN: Record<OrderEventStream, string> = {
    'order-changed': 'customFieldsErpchangedversion',
    'order-state': 'customFieldsErpstateversion',
};

export interface OrderBatchState {
    orderId: string;
    isExternal: boolean;
    storedVersion: string | null;
}

const BATCH_IDS_MAX = 1000;

export type OrderEventGuardResult<T> = { stale: true } | { stale: false; value: T };

// Per-stream source version of the newest event applied to an order (#414). A delivery older than it is
// ignored, so the inbox row of the newest version is no longer needed as the version reference.
@Injectable()
export class OrderEventVersionService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Runs `work` unless the order already holds a newer version of this stream; records the version after it.
    async apply<T>(
        ctx: RequestContext,
        erpOrderId: string,
        stream: OrderEventStream,
        version: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<OrderEventGuardResult<T>> {
        return withAggregateLock(
            this.connection,
            ctx,
            `order-event-version:${erpOrderId}`,
            async txCtx => {
                const column = COLUMN[stream];
                const repo = this.connection.getRepository(txCtx, Order);
                const [row] = await repo.query(
                    `SELECT "${column}" AS stored FROM "order" WHERE "customFieldsErporderid" = $1 LIMIT 1`,
                    [erpOrderId],
                );
                const stored: string | null = row?.stored ?? null;
                if (stored !== null && isNewerVersion(stored, version)) return { stale: true };
                const value = await work(txCtx);
                if (stored === null || isNewerVersion(version, stored)) {
                    await repo.query(
                        `UPDATE "order" SET "${column}" = $2 WHERE "customFieldsErporderid" = $1`,
                        [erpOrderId, version],
                    );
                }
                return { stale: false, value };
            },
        );
    }

    // One query for a batch: the stored order and its stream version per ERP order id (absent id: no order stored).
    async loadBatch(
        ctx: RequestContext,
        stream: OrderEventStream,
        erpOrderIds: string[],
    ): Promise<Map<string, OrderBatchState>> {
        const column = COLUMN[stream];
        const rows = await ctxQueryBounded<{
            erpOrderId: string;
            id: string;
            isExternal: boolean | null;
            stored: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT "customFieldsErporderid" AS "erpOrderId", id,
                    "customFieldsIsexternal" AS "isExternal", "${column}" AS stored
               FROM "order" WHERE "customFieldsErporderid" = ANY($1::text[]) ORDER BY id`,
            [erpOrderIds],
            BATCH_IDS_MAX,
        );
        const found = new Map<string, OrderBatchState>();
        for (const row of rows) {
            if (found.has(row.erpOrderId)) continue;
            found.set(row.erpOrderId, {
                orderId: String(row.id),
                isExternal: row.isExternal === true,
                storedVersion: row.stored,
            });
        }
        return found;
    }

    // Same lock key as apply(), taken for the whole batch in one statement in a stable order.
    async lockBatch(ctx: RequestContext, erpOrderIds: string[]): Promise<void> {
        await lockAggregates(
            this.connection,
            ctx,
            erpOrderIds.map(id => `order-event-version:${id}`),
        );
    }

    // Writes the newest applied version per order in one statement; the caller holds the batch locks.
    async recordBatch(
        ctx: RequestContext,
        stream: OrderEventStream,
        versions: Map<string, string>,
    ): Promise<void> {
        if (versions.size === 0) return;
        const column = COLUMN[stream];
        await this.connection.getRepository(ctx, Order).query(
            `UPDATE "order" SET "${column}" = v.version
               FROM unnest($1::text[], $2::text[]) AS v(erp_id, version)
              WHERE "customFieldsErporderid" = v.erp_id`,
            [[...versions.keys()], [...versions.values()]],
        );
    }
}
