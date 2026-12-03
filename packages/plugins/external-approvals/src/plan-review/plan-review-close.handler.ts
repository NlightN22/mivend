import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import { PLAN_REVIEW_KIND } from './plan-review-body';
import { planReviewLockKey } from './plan-review-planner.service';

// The owner completing the task (or Work closing it) marks the row closed; a closed row is not opened again for the same owner.
@Injectable()
export class PlanReviewCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event = parseClosed(value, PLAN_REVIEW_KIND);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn('Rejected a plan.review closed message: invalid payload', loggerCtx);
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ changeUuid: string }>(
            this.connection,
            ctx,
            `SELECT "changeUuid" FROM external_plan_review_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (!found) return 'foreign';
        return withAggregateLock(
            this.connection,
            ctx,
            planReviewLockKey(found.changeUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_plan_review_task
                    SET status = 'closed', "closedOutcome" = $2, "sendStatus" = 'idle', "pendingBody" = NULL,
                        "pendingCloses" = false, "nextRetryAt" = NULL, "updatedAt" = now()
                  WHERE "businessKey" = $1 AND status = 'open' RETURNING id) SELECT id FROM upd`,
                    [event.businessKey, event.outcome],
                );
                return updated.length > 0 ? 'applied' : 'duplicate';
            },
        );
    }
}
