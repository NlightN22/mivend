import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import type { RebateApprovalOutcome } from './rebate-approval.service';
import { partnerLockKey } from './rebate-basis';
import { RebateFactPort } from './rebate-fact-source';
import { overlappingRebate } from './rebate-live-overlap';
import { programLockKey } from './rebate-program-error';

export interface RebateParticipationDecision {
    participationUuid: string;
    attempt: number;
    outcome: RebateApprovalOutcome;
}

export type RebateParticipationDecisionResult =
    | { applied: true; invalidated?: string }
    | { applied: false; reason: string };

interface Row {
    status: string;
    attempt: number;
    programUuid: string;
    partnerUuid: string;
    programStatus: string;
    periodFrom: string;
    periodTo: string;
}

// The decision of a rejoin; locks in the order joining takes them: partner, then program.
@Injectable()
export class RebateParticipationApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
    ) {}

    async withLock<T>(
        ctx: RequestContext,
        participationUuid: string,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        const row = await this.row(ctx, participationUuid);
        if (!row) return work(ctx);
        return withAggregateLock(
            this.connection,
            ctx,
            partnerLockKey(row.partnerUuid),
            partnerCtx =>
                withAggregateLock(
                    this.connection,
                    partnerCtx,
                    programLockKey(row.programUuid),
                    work,
                ),
        );
    }

    async applyDecision(
        ctx: RequestContext,
        input: RebateParticipationDecision,
    ): Promise<RebateParticipationDecisionResult> {
        return this.withLock(ctx, input.participationUuid, async txCtx => {
            const row = await this.row(txCtx, input.participationUuid);
            if (!row) return { applied: false, reason: 'The participation does not exist' };
            if (row.attempt !== input.attempt) {
                return { applied: false, reason: 'The result is for another version' };
            }
            if (row.status !== 'approval') {
                return { applied: false, reason: `The participation is already ${row.status}` };
            }
            const approved = input.outcome === 'approved';
            // Another rebate may have appeared while the approvers were deciding.
            const clash = approved
                ? await overlappingRebate(this.connection, txCtx, this.facts, {
                      owner: { kind: 'program', uuid: row.programUuid },
                      partnerUuid: row.partnerUuid,
                      periodFrom: row.periodFrom,
                      periodTo: row.periodTo,
                  })
                : null;
            const ended = row.programStatus === 'ended';
            const join = approved && !clash && !ended;
            await ctxQuery(
                this.connection,
                txCtx,
                `UPDATE rebate_program_participation
                    SET status = $2::varchar, "joinedAt" = CASE WHEN $2::varchar = 'joined' THEN now() ELSE "joinedAt" END,
                        "updatedAt" = now()
                  WHERE uuid = $1`,
                [input.participationUuid, join ? 'joined' : 'declined'],
            );
            if (!approved || join) return { applied: true };
            const reason = clash ? `Another rebate overlaps: ${clash}` : 'The program has ended';
            return { applied: true, invalidated: reason };
        });
    }

    private async row(ctx: RequestContext, uuid: string): Promise<Row | undefined> {
        const [row] = await ctxQuery<Row[]>(
            this.connection,
            ctx,
            `SELECT x.status, x.attempt, x."programUuid", x."partnerUuid", p.status AS "programStatus",
                    p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo"
               FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE x.uuid = $1 LIMIT 1`,
            [uuid],
        );
        return row;
    }
}
