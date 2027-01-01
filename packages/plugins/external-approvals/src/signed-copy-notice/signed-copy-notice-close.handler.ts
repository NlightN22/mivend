import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import { SIGNED_COPY_NOTICE_KIND, signedCopyNoticeLockKey } from './signed-copy-notice-body';

// Work closing the reminder marks the row closed; the planner never reopens a pair it already sent.
@Injectable()
export class SignedCopyNoticeCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event = parseClosed(value, SIGNED_COPY_NOTICE_KIND, ['not-needed']);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn(
                'Rejected a contract.signed-copy-block-soon closed message: invalid payload',
                loggerCtx,
            );
            return 'rejected';
        }
        const known = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT id FROM external_signed_copy_notice_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (known.length === 0) return 'foreign';
        return withAggregateLock(
            this.connection,
            ctx,
            signedCopyNoticeLockKey(event.businessKey),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_signed_copy_notice_task
                    SET status = 'closed', "closedOutcome" = $2, "sendStatus" = 'idle', "pendingBody" = NULL,
                        "pendingCloses" = false, "nextRetryAt" = NULL, "updatedAt" = now()
                  WHERE "businessKey" = $1 AND status = 'open' RETURNING id) SELECT id FROM upd`,
                    [event.businessKey, event.outcome],
                );
                return updated.length === 0 ? 'duplicate' : 'applied';
            },
        );
    }
}
