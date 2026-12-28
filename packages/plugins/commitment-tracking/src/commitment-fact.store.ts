import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { LeftOut } from '@mivend/plugin-counterparty';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { monthStart, type Evaluation } from './commitment-evaluation';
import type { CommitmentFigures } from './commitment-figures.service';

export interface CommitmentFactView {
    commitmentId: number;
    state: string;
    unreachable: boolean;
    ratio: string | null;
    consumed: string | null;
    planToDate: string | null;
    projected: string | null;
    paceRequired: string | null;
    paceActual: string | null;
    evaluatedAt: Date;
    forecastRatio: string | null;
    decisionResolution: string | null;
    decisionReason: string | null;
    decidedAt: Date | null;
    leftOut: LeftOut | null;
}

export interface CommitmentCutoffView {
    commitmentId: number;
    month: string;
    cutoffDate: string;
    state: string;
    ratio: string | null;
    consumed: string;
    planToDate: string;
    projected: string;
}

export const CUTOFF_MONTHS = 12;

export interface FactStamps {
    lastReminderAt: Date | null;
    lastDecisionNoticeAt: Date | null;
    lastForecastNoticeAt: Date | null;
    decisionResolution: string | null;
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
        const [row] = await ctxQuery<FactStamps[]>(
            this.connection,
            ctx,
            `SELECT "lastReminderAt", "lastDecisionNoticeAt", "lastForecastNoticeAt", "decisionResolution" FROM contract_commitment_fact
              WHERE "commitmentId" = $1 LIMIT 1 FOR UPDATE`,
            [commitmentId],
        );
        return row;
    }

    async findViews(ctx: RequestContext, commitmentIds: number[]): Promise<CommitmentFactView[]> {
        if (commitmentIds.length === 0) return [];
        return ctxQueryBounded<CommitmentFactView>(
            this.connection,
            ctx,
            `SELECT "commitmentId", state, unreachable, ratio::text, consumed::text, "planToDate"::text,
                    projected::text, "paceRequired"::text, "paceActual"::text, "forecastRatio"::text, "evaluatedAt",
                    "decisionResolution", "decisionReason", "decidedAt", "leftOut"
               FROM contract_commitment_fact WHERE "commitmentId" = ANY($1::int[])`,
            [commitmentIds],
            commitmentIds.length,
        );
    }

    // The latest 12 months of each commitment, oldest first.
    async findCutoffs(
        ctx: RequestContext,
        commitmentIds: number[],
    ): Promise<CommitmentCutoffView[]> {
        if (commitmentIds.length === 0) return [];
        return ctxQueryBounded<CommitmentCutoffView>(
            this.connection,
            ctx,
            `SELECT * FROM (
                SELECT "commitmentId", to_char(month, 'YYYY-MM-DD') AS month, to_char("cutoffDate", 'YYYY-MM-DD') AS "cutoffDate",
                       state, ratio::text, consumed::text, "planToDate"::text, projected::text,
                       row_number() OVER (PARTITION BY "commitmentId" ORDER BY month DESC) AS rn
                  FROM contract_commitment_cutoff WHERE "commitmentId" = ANY($1::int[])
             ) c WHERE rn <= ${CUTOFF_MONTHS} ORDER BY "commitmentId", month`,
            [commitmentIds],
            commitmentIds.length * CUTOFF_MONTHS,
        );
    }

    async write(
        ctx: RequestContext,
        commitmentId: number,
        evaluation: Evaluation,
        { consumed, leftOut }: CommitmentFigures,
        now: Date,
        stamps: FactStamps,
        forecast: number | null,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `UPDATE contract_commitment_fact SET state = $2, unreachable = $3, ratio = $4, consumed = $5,
                "planToDate" = $6, projected = $7, "paceRequired" = $8, "paceActual" = $9, "evaluatedAt" = $10,
                "lastReminderAt" = $11, "lastDecisionNoticeAt" = $12, "leftOut" = $13,
                "forecastRatio" = $14, "lastForecastNoticeAt" = $15, "updatedAt" = now()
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
                leftOut ? JSON.stringify(leftOut) : null,
                forecast === null ? null : fixed(forecast, 4),
                stamps.lastForecastNoticeAt,
            ],
        );
    }

    // One row per commitment and month, rewritten by each run of the month; a past month keeps its last figures.
    async writeCutoff(
        ctx: RequestContext,
        commitmentId: number,
        day: string,
        evaluation: Evaluation,
        consumed: number,
    ): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO contract_commitment_cutoff (uuid, "commitmentId", month, "cutoffDate", state, ratio, consumed, "planToDate", projected)
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT ("commitmentId", month) DO UPDATE SET "cutoffDate" = EXCLUDED."cutoffDate", state = EXCLUDED.state,
                ratio = EXCLUDED.ratio, consumed = EXCLUDED.consumed, "planToDate" = EXCLUDED."planToDate",
                projected = EXCLUDED.projected, "updatedAt" = now()`,
            [
                commitmentId,
                monthStart(day),
                day,
                evaluation.level,
                evaluation.ratio === null ? null : fixed(evaluation.ratio, 4),
                fixed(consumed, 3),
                fixed(evaluation.planToDate, 3),
                fixed(evaluation.projected, 3),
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
