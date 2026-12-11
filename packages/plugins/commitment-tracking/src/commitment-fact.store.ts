import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { Evaluation } from './commitment-evaluation';

export interface FactStamps {
    lastReminderAt: Date | null;
    lastDecisionNoticeAt: Date | null;
}

const fixed = (value: number, digits: number): string => value.toFixed(digits);

@Injectable()
export class CommitmentFactStore {
    constructor(private readonly connection: TransactionalConnection) {}

    // The caller holds the commitment lock; the row is created empty on the first evaluation.
    async lockStamps(ctx: RequestContext, commitmentId: number): Promise<FactStamps> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO contract_commitment_fact (uuid, "commitmentId", state, "evaluatedAt")
             VALUES (gen_random_uuid(), $1, 'UNAVAILABLE', now()) ON CONFLICT ("commitmentId") DO NOTHING`,
            [commitmentId],
        );
        // unbounded-ok: unique commitmentId, at most one row
        const [row] = await ctxQuery<FactStamps[]>(
            this.connection,
            ctx,
            `SELECT "lastReminderAt", "lastDecisionNoticeAt" FROM contract_commitment_fact
              WHERE "commitmentId" = $1 FOR UPDATE`,
            [commitmentId],
        );
        return row;
    }

    async write(
        ctx: RequestContext,
        commitmentId: number,
        evaluation: Evaluation,
        consumed: number,
        now: Date,
        stamps: FactStamps,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE contract_commitment_fact SET state = $2, unreachable = $3, ratio = $4, consumed = $5,
                "planToDate" = $6, projected = $7, "paceRequired" = $8, "paceActual" = $9, "evaluatedAt" = $10,
                "lastReminderAt" = $11, "lastDecisionNoticeAt" = $12, "updatedAt" = now()
              WHERE "commitmentId" = $1`,
            [
                commitmentId,
                evaluation.level,
                evaluation.unreachable,
                evaluation.ratio === null ? null : fixed(evaluation.ratio, 4),
                fixed(consumed, 3),
                fixed(evaluation.planToDate, 3),
                fixed(evaluation.projected, 3),
                fixed(evaluation.paceRequired, 6),
                fixed(evaluation.paceActual, 6),
                now,
                stamps.lastReminderAt,
                stamps.lastDecisionNoticeAt,
            ],
        );
    }

    // The explicit info record of a source that could not be read: the last figures stay, nothing becomes zero.
    async markUnread(
        ctx: RequestContext,
        commitmentIds: number[],
        state: 'UNAVAILABLE' | 'STALE',
        now: Date,
    ): Promise<void> {
        if (commitmentIds.length === 0) return;
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO contract_commitment_fact (uuid, "commitmentId", state, "evaluatedAt")
             SELECT gen_random_uuid(), id, $2, $3 FROM unnest($1::int[]) AS id
             ON CONFLICT ("commitmentId") DO UPDATE
                SET state = EXCLUDED.state, "evaluatedAt" = EXCLUDED."evaluatedAt", "updatedAt" = now()`,
            [commitmentIds, state, now],
        );
    }
}
