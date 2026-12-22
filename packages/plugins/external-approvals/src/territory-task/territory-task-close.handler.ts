import { Injectable, Logger } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import { EXCHANGE_STUCK_KIND } from '../exchange-stuck/exchange-stuck-body';
import { loggerCtx } from '../types';
import { TERRITORY_TASK_KIND } from './territory-task-body';
import type { TerritoryTaskKind } from '../entities/external-territory-task-episode.entity';
import { territoryTaskLockKey } from './episode-queue';
import { RANGE_GAIN_TASK_KIND } from './range-gain-body';

export const ACTION_TASK_CLOSED = 'action-task.closed';
const OUTCOMES = ['completed', 'auto-closed', 'superseded-by-new-episode'];

export type TaskCloseOutcome = 'applied' | 'duplicate' | 'foreign' | 'rejected';

interface ClosedEvent {
    businessKey: string;
    outcome: string;
}

export function parseClosed(
    value: string | null,
    kind: string = TERRITORY_TASK_KIND,
    extraOutcomes: readonly string[] = [],
): ClosedEvent | 'invalid' | null {
    if (!value) return null;
    let raw: unknown;
    try {
        raw = JSON.parse(value);
    } catch {
        return null;
    }
    if (!raw || typeof raw !== 'object') return null;
    const event = raw as Record<string, unknown>;
    if (event.eventType !== ACTION_TASK_CLOSED) return null;
    const payload = event.payload as Record<string, unknown> | undefined;
    if (!payload || payload.kind !== kind) return null;
    const { businessKey, outcome } = payload;
    if (typeof businessKey !== 'string' || typeof outcome !== 'string') return 'invalid';
    return OUTCOMES.includes(outcome) || extraOutcomes.includes(outcome)
        ? { businessKey, outcome }
        : 'invalid';
}

// The closing of the Work task marks the episode closed; whether a new one starts is decided by the next daily pass.
@Injectable()
export class TerritoryTaskCloseHandler {
    constructor(private readonly connection: TransactionalConnection) {}

    async tryHandle(ctx: RequestContext, value: string | null): Promise<TaskCloseOutcome | null> {
        let kind: TerritoryTaskKind = TERRITORY_TASK_KIND;
        let event = parseClosed(value);
        if (event === null) {
            kind = RANGE_GAIN_TASK_KIND;
            event = parseClosed(value, kind);
        }
        if (event === null) {
            kind = EXCHANGE_STUCK_KIND;
            event = parseClosed(value, kind, ['not-needed']);
        }
        if (event === null) return null;
        if (event === 'invalid') {
            Logger.warn('Rejected an action-task.closed message: invalid payload', loggerCtx);
            return 'rejected';
        }
        const [found] = await ctxQueryBounded<{ subjectErpId: string }>(
            this.connection,
            ctx,
            `SELECT "subjectErpId" FROM external_territory_task_episode WHERE "businessKey" = $1 AND "taskKind" = $2`,
            [event.businessKey, kind],
            1,
        );
        if (!found) return 'foreign';
        const { businessKey, outcome } = event;
        return withAggregateLock(
            this.connection,
            ctx,
            territoryTaskLockKey(found.subjectErpId, kind),
            async txCtx => {
                const updated = await ctxQuery<Array<{ id: number }>>(
                    this.connection,
                    txCtx,
                    `WITH upd AS (UPDATE external_territory_task_episode
                        SET status = 'closed', "closedOutcome" = $2, "sendStatus" = 'idle',
                            "pendingBody" = NULL, "pendingHash" = NULL, "pendingCloses" = false,
                            "nextRetryAt" = NULL, "updatedAt" = now()
                      WHERE "businessKey" = $1 AND status = 'open' RETURNING id) SELECT id FROM upd`,
                    [businessKey, outcome],
                );
                return updated.length > 0 ? 'applied' : 'duplicate';
            },
        );
    }
}
