import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import { COMMITMENT_DECISION_KIND, commitmentDecisionLockKey } from './commitment-decision-body';

// Work closing the task (the manager in Work, or the plan.review period passing) marks the row closed; it is not reopened for the same manager.
@Injectable()
export class CommitmentDecisionCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event = parseClosed(value, COMMITMENT_DECISION_KIND);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn(
                'Rejected a contract.commitment-decision closed message: invalid payload',
                loggerCtx,
            );
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ commitmentUuid: string }>(
            this.connection,
            ctx,
            `SELECT "commitmentUuid" FROM external_commitment_decision_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (!found) return 'foreign';
        return withAggregateLock(
            this.connection,
            ctx,
            commitmentDecisionLockKey(found.commitmentUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_commitment_decision_task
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
