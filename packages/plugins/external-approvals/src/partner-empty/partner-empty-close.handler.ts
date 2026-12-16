import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';
import { PartnerEmptyPort } from '@mivend/plugin-partners';

import { parseClosed, type TaskCloseOutcome } from '../territory-task/territory-task-close.handler';
import { loggerCtx } from '../types';
import { PARTNER_EMPTY_KIND, partnerEmptyLockKey } from './partner-empty-body';

const RESOLUTIONS = ['closed', 'moved-to-another-partner', 'counterparty-restored'];

function resolutionOf(value: string | null): string | null {
    try {
        const payload = (JSON.parse(value ?? '') as { payload?: { resolution?: unknown } }).payload;
        const resolution = payload?.resolution;
        return typeof resolution === 'string' && RESOLUTIONS.includes(resolution)
            ? resolution
            : null;
    } catch {
        return null;
    }
}

// The person's word is only recorded; the partner is deactivated only if the check, run again, finds nothing attached.
@Injectable()
export class PartnerEmptyCloseHandler {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly empty: PartnerEmptyPort,
    ) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        const event = parseClosed(value, PARTNER_EMPTY_KIND);
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn(
                'Rejected a partner.no-counterparties closed message: invalid payload',
                loggerCtx,
            );
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ partnerUuid: string }>(
            this.connection,
            ctx,
            `SELECT "partnerUuid"::text AS "partnerUuid" FROM external_partner_empty_task WHERE "businessKey" = $1`,
            [event.businessKey],
            1,
        );
        if (!found) return 'foreign';
        const resolution = resolutionOf(value);
        const partnerId = await withAggregateLock(
            this.connection,
            ctx,
            partnerEmptyLockKey(found.partnerUuid),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_partner_empty_task
                        SET status = 'closed', "closedOutcome" = $2, resolution = $3, "sendStatus" = 'idle',
                            "pendingBody" = NULL, "pendingCloses" = false, "nextRetryAt" = NULL, "updatedAt" = now()
                      WHERE "businessKey" = $1 AND status = 'open' RETURNING id) SELECT id FROM upd`,
                    [event.businessKey, event.outcome, resolution],
                );
                if (updated.length === 0) return null;
                const [partner] = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `SELECT id FROM partner WHERE uuid = $1`,
                    [found.partnerUuid],
                );
                return partner?.id ?? null;
            },
        );
        if (partnerId === null) return 'duplicate';
        await this.empty.evaluate(ctx, partnerId, { dryRun: false, allowTask: false });
        return 'applied';
    }
}
