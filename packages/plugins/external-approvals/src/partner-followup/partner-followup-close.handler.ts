import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import { PARTNER_FOLLOWUP_KIND, partnerFollowupLockKey } from './partner-followup-body';

// Work closing the task marks the row closed and, for the assignee's completed or not-needed, the record; it is not reopened.
@Injectable()
export class PartnerFollowupCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event = parseClosed(value, PARTNER_FOLLOWUP_KIND, ['not-needed']);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn('Rejected a partner.followup closed message: invalid payload', loggerCtx);
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ recordUuid: string }>(
            this.connection,
            ctx,
            `SELECT "recordUuid" FROM external_partner_followup_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (!found) return 'foreign';
        return withAggregateLock(
            this.connection,
            ctx,
            partnerFollowupLockKey(found.recordUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_partner_followup_task
                    SET status = 'closed', "closedOutcome" = $2, "sendStatus" = 'idle', "pendingBody" = NULL,
                        "pendingCloses" = false, "nextRetryAt" = NULL, "updatedAt" = now()
                  WHERE "businessKey" = $1 AND status = 'open' RETURNING id) SELECT id FROM upd`,
                    [event.businessKey, event.outcome],
                );
                if (updated.length === 0) return 'duplicate';
                if (event.outcome === 'completed' || event.outcome === 'not-needed') {
                    await ctxQuery(
                        this.connection,
                        txCtx,
                        `UPDATE partner_lifecycle_record SET "followUpOutcome" = $2, "followUpClosedAt" = now(), "updatedAt" = now()
                          WHERE uuid = $1 AND "followUpOutcome" IS NULL`,
                        [found.recordUuid, event.outcome],
                    );
                }
                return 'applied';
            },
        );
    }
}
