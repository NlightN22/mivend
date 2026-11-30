import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import type { ApprovalState } from './approval-state';
import { ExternalApprovalResult } from './entities/external-approval-result.entity';
import type { KindRequestSnapshot } from './order-approval-aggregate';
import { writeOrderApprovalState } from './order-approval-state';
import type { NewResultRow, RequestRow, ResultStore, ResultTx } from './result-store';

const REQUEST_COLUMNS = `id, uuid, "orderId", "orderUuid", "approvalType", version, status, "approvalId", "cancelKey", "cancelReason"`;
const FIND_REQUEST = `SELECT ${REQUEST_COLUMNS} FROM external_approval_request
    WHERE "approvalId" = $1
       OR ($2::text IS NOT NULL AND ("idempotencyKey"::text = $2 OR "cancelKey"::text = $2))
    ORDER BY COALESCE("approvalId" = $1, false) DESC, version DESC LIMIT 1`;

@Injectable()
export class SqlResultStore implements ResultStore {
    constructor(private readonly connection: TransactionalConnection) {}

    async findOrderId(
        ctx: RequestContext,
        approvalId: string,
        causationId: string | undefined,
    ): Promise<number | null> {
        const [row] = await ctxQuery<Array<{ orderId: number }>>(
            this.connection,
            ctx,
            FIND_REQUEST.replace(REQUEST_COLUMNS, '"orderId"'),
            [approvalId, causationId ?? null],
        );
        return row?.orderId ?? null;
    }

    insertResult(ctx: RequestContext, row: NewResultRow): Promise<boolean> {
        return this.insert(ctx, row);
    }

    inOrderLock<T>(
        ctx: RequestContext,
        orderId: number,
        work: (tx: ResultTx) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `order-approval:${orderId}`, txCtx =>
            work(this.tx(txCtx)),
        );
    }

    private tx(ctx: RequestContext): ResultTx {
        const query = <R>(sql: string, params: unknown[]): Promise<R> =>
            ctxQuery<R>(this.connection, ctx, sql, params);
        return {
            findRequest: async (approvalId, causationId) => {
                const [row] = await query<RequestRow[]>(FIND_REQUEST, [
                    approvalId,
                    causationId ?? null,
                ]);
                return row ?? null;
            },
            currentVersion: async (orderUuid, approvalType) => {
                const [row] = await query<Array<{ version: number }>>(
                    `SELECT max(version) AS version FROM external_approval_request
                      WHERE "orderUuid" = $1 AND "approvalType" = $2`,
                    [orderUuid, approvalType],
                );
                return row?.version ?? 0;
            },
            insertResult: row => this.insert(ctx, row),
            completeRequest: async input => {
                const updated = await query<Array<{ id: number }>>(
                    `WITH upd AS (UPDATE external_approval_request
                        SET status = 'completed', "approvalId" = $2, outcome = $3, "outcomeReason" = $4,
                            "completedAt" = now(), "updatedAt" = now()
                      WHERE id = $1 AND status NOT IN ('completed', 'not-required') RETURNING id)
                     SELECT id FROM upd`,
                    [input.id, input.approvalId, input.outcome, input.reason],
                );
                return updated.length > 0;
            },
            latestRequests: orderId =>
                query<KindRequestSnapshot[]>(
                    `SELECT * FROM (
                       SELECT DISTINCT ON ("approvalType") "approvalType", version, status, outcome,
                              "outcomeReason", "httpStatus", "lastError", "cancelKey"
                         FROM external_approval_request WHERE "orderId" = $1
                        ORDER BY "approvalType", version DESC) latest
                      WHERE NOT ("cancelKey" IS NOT NULL AND (outcome IS NULL OR outcome = 'cancelled'))`,
                    [orderId],
                ),
            orderApprovalState: async orderId => {
                const [row] = await query<Array<{ state: ApprovalState }>>(
                    `SELECT "customFieldsApprovalstate" AS state FROM "order" WHERE id = $1`,
                    [orderId],
                );
                return row?.state ?? null;
            },
            writeOrderState: (orderId, state, reason, detail) =>
                writeOrderApprovalState(this.connection, ctx, orderId, state, reason, detail),
        };
    }

    private async insert(ctx: RequestContext, row: NewResultRow): Promise<boolean> {
        const result = await this.connection
            .getRepository(ctx, ExternalApprovalResult)
            .createQueryBuilder()
            .insert()
            .values({ ...row, uuid: randomUUID(), receivedAt: new Date() })
            .orIgnore()
            .execute();
        return Array.isArray(result.raw) && result.raw.length > 0;
    }
}
