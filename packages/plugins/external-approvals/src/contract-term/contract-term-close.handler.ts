import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import {
    CONTRACT_BLOCKED_KIND,
    CONTRACT_EXPIRY_KIND,
    contractTermLockKey,
} from './contract-term-body';

// Work closing the task marks the row closed; a task the person ended is not opened again for the same term.
@Injectable()
export class ContractTermCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event =
            parseClosed(value, CONTRACT_EXPIRY_KIND, ['not-needed']) ??
            parseClosed(value, CONTRACT_BLOCKED_KIND, ['not-needed']);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn('Rejected a contract term closed message: invalid payload', loggerCtx);
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ contractUuid: string }>(
            this.connection,
            ctx,
            `SELECT "contractUuid" FROM external_contract_term_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (!found) return 'foreign';
        return withAggregateLock(
            this.connection,
            ctx,
            contractTermLockKey(found.contractUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_contract_term_task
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
