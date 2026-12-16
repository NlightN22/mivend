import { Injectable, Logger } from '@nestjs/common';
import {
    EntityNotFoundError,
    Order,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { CheckRegistry, CheckResult, ChecksService } from '@mivend/plugin-checks';
import type { CheckRunResult, ResolvedFinding } from '@mivend/plugin-checks';
import { randomUUID } from 'node:crypto';
import { ctxQuery, withSavepoint } from 'shared';

import { OrderRecomputeHookRegistry } from './order-recompute-hook.registry';
import { ORDER_SUBJECT_TYPE } from './order-check-subject';
import type { OrderCheckStage } from './order-check-subject';
import { OrderCheckSubjectRegistrar } from './order-check-subject.registrar';
import { loggerCtx } from './types';

const MAX_FAILURE_MESSAGE = 500;
const MAX_PENDING_FAILURE_WRITES = 100;
const FAILURE_RETENTION_DAYS = 30;
const RESERVE_GATE_STAGES: readonly OrderCheckStage[] = ['pre-reserve', 'pre-send-to-erp'];

// The single caller of runChecks for orders: keeps one current result set per order and the list flag.
@Injectable()
export class OrderChecksService {
    private pendingFailureWrites = 0;
    private droppedFailureWrites = 0;

    constructor(
        private connection: TransactionalConnection,
        private checks: ChecksService,
        private registry: CheckRegistry,
        private registrar: OrderCheckSubjectRegistrar,
        private requestContextService: RequestContextService,
        private recomputeHooks?: OrderRecomputeHookRegistry,
    ) {}

    async run(
        ctx: RequestContext,
        orderId: string,
        stage: OrderCheckStage,
    ): Promise<CheckRunResult> {
        // runChecks takes the order lock first; it is held to the end of this transaction, so the cleanup below is covered.
        return this.connection.withTransaction(ctx, async txCtx => {
            const result = await this.checks.runChecks(txCtx, ORDER_SUBJECT_TYPE, orderId, stage);
            // Every stage evaluates the same facts, so the newest run supersedes older stages' rows.
            const codes = this.registry.listForStage(ORDER_SUBJECT_TYPE, stage).map(p => p.code);
            const repo = this.connection.getRepository(txCtx, CheckResult);
            if (codes.length > 0) {
                await repo
                    .createQueryBuilder()
                    .delete()
                    .where('"subjectType" = :type AND "subjectId" = :orderId', {
                        type: ORDER_SUBJECT_TYPE,
                        orderId,
                    })
                    .andWhere('stage <> :stage AND "checkCode" IN (:...codes)', { stage, codes })
                    .execute();
            }
            await this.syncFlag(txCtx, orderId);
            return result;
        });
    }

    // A hold (send-only checks aside) stops every trigger, a manual confirmation included; a failing check holds too (docs/checks-and-policies.md).
    async isHeld(ctx: RequestContext, orderId: string): Promise<boolean> {
        let stage: OrderCheckStage = RESERVE_GATE_STAGES[0];
        try {
            return await this.connection.withTransaction(ctx, txCtx =>
                withSavepoint(this.connection, txCtx, async () => {
                    let held = false;
                    for (stage of RESERVE_GATE_STAGES) {
                        const { findings } = await this.run(txCtx, orderId, stage);
                        held = this.holdsReserve(findings) || held;
                    }
                    return held;
                }),
            );
        } catch (error) {
            this.recordFailure(orderId, stage, error);
            return true;
        }
    }

    // The verdict of isHeld without its writes (no lock, no stored results, no failure record), for a read.
    async previewHold(ctx: RequestContext, orderId: string): Promise<'held' | 'failed' | null> {
        try {
            const load = this.registry.getSubjectType(ORDER_SUBJECT_TYPE).loadSubject;
            const subject: unknown = await load?.(ctx, orderId);
            if (!subject) return 'failed';
            let held = false;
            for (const stage of RESERVE_GATE_STAGES) {
                const { findings } = await this.checks.evaluateWithInput(
                    ctx,
                    ORDER_SUBJECT_TYPE,
                    subject,
                    stage,
                    null,
                );
                held = this.holdsReserve(findings) || held;
            }
            return held ? 'held' : null;
        } catch (error) {
            Logger.error(
                `Order checks failed while previewing order ${orderId}: ${String(error)}`,
                error instanceof Error ? error.stack : undefined,
                loggerCtx,
            );
            return 'failed';
        }
    }

    private holdsReserve(findings: ResolvedFinding[]): boolean {
        return findings.some(
            f =>
                (f.consequence === 'hold' || f.consequence === 'block') &&
                !this.registry.getCheck(f.checkCode)?.sendOnly,
        );
    }

    // Best effort: bounded queue, dropped (and counted in the log) when full, lost on shutdown.
    // Deferred, not awaited, on a fresh ctx: the caller never waits for a second connection, and its rollback keeps the record.
    recordFailure(orderId: string, stage: OrderCheckStage, error: unknown): void {
        const message = error instanceof Error ? error.message : String(error);
        Logger.error(
            `Order checks failed for order ${orderId} at ${stage}, the order is held: ${message}`,
            error instanceof Error ? error.stack : undefined,
            loggerCtx,
        );
        if (this.pendingFailureWrites >= MAX_PENDING_FAILURE_WRITES) {
            this.droppedFailureWrites += 1;
            Logger.error(
                `Check failure record dropped (queue full); ${this.droppedFailureWrites} dropped so far`,
                undefined,
                loggerCtx,
            );
            return;
        }
        this.pendingFailureWrites += 1;
        setImmediate(() => {
            this.requestContextService
                .create({ apiType: 'admin' })
                .then(ctx =>
                    ctxQuery(
                        this.connection,
                        ctx,
                        `INSERT INTO order_check_failure ("uuid", "orderId", "stage", "message") VALUES ($1, $2, $3, $4)`,
                        [randomUUID(), orderId, stage, message.slice(0, MAX_FAILURE_MESSAGE)],
                    ),
                )
                .finally(() => (this.pendingFailureWrites -= 1))
                .catch((recordError: unknown) =>
                    Logger.error(
                        `Could not record the check failure: ${String(recordError)}`,
                        undefined,
                        loggerCtx,
                    ),
                );
        });
    }

    async pruneFailures(ctx: RequestContext): Promise<number> {
        const result = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `DELETE FROM order_check_failure WHERE "createdAt" < now() - interval '${FAILURE_RETENTION_DAYS} days' RETURNING id`,
        );
        return result.length;
    }

    async recompute(ctx: RequestContext, orderId: string): Promise<CheckResult[]> {
        const visible = await this.registrar.visibleIds(ctx, [orderId]);
        if (!visible.has(orderId)) throw new EntityNotFoundError('Order', orderId);
        await this.recomputeHooks?.run(ctx, orderId);
        await this.run(ctx, orderId, 'on-edit');
        return this.checks.findResults(ctx, ORDER_SUBJECT_TYPE, orderId);
    }

    private async syncFlag(ctx: RequestContext, orderId: string): Promise<void> {
        const count = await this.connection
            .getRepository(ctx, CheckResult)
            .count({ where: { subjectType: ORDER_SUBJECT_TYPE, subjectId: orderId } });
        const repo = this.connection.getRepository(ctx, Order);
        const current = await repo.findOne({ where: { id: orderId } });
        if (!current || current.customFields?.hasCheckFindings === count > 0) return;
        await repo.update(orderId, { customFields: { hasCheckFindings: count > 0 } });
    }
}
