import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractEditService } from '@mivend/plugin-counterparty';
import { ctxQuery, ctxQueryBounded, withAggregateLock } from 'shared';

import {
    CommitmentDecisionError,
    checkDecision,
    type CheckedDecision,
} from './commitment-decision';
import { commitmentLockKey } from './commitment-shortfall.service';

export interface RecordedDecision {
    resolution: string;
    reason: string | null;
    decidedAt: Date;
}

interface LockedFact {
    unreachable: boolean;
    decisionResolution: string | null;
    decisionReason: string | null;
    decidedAt: Date | null;
}

// Records what the manager decided; mivend zeroes no limit and ends no contract, those go through the limit request and the ERP.
@Injectable()
export class CommitmentDecisionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly contracts: ContractEditService,
    ) {}

    async decide(
        ctx: RequestContext,
        commitmentId: string,
        resolution: string,
        reason: string | null | undefined,
    ): Promise<RecordedDecision> {
        const checked = checkDecision(resolution, reason);
        const id = Number(commitmentId);
        if (!Number.isSafeInteger(id)) throw new CommitmentDecisionError('notFound');
        await this.assertVisible(ctx, id);
        return withAggregateLock(this.connection, ctx, commitmentLockKey(id), async txCtx => {
            const [fact] = await ctxQuery<LockedFact[]>(
                this.connection,
                txCtx,
                `SELECT unreachable, "decisionResolution", "decisionReason", "decidedAt"
                   FROM contract_commitment_fact WHERE "commitmentId" = $1 LIMIT 1 FOR UPDATE`,
                [id],
            );
            if (!fact) throw new CommitmentDecisionError('notUnreachable');
            if (fact.decisionResolution !== null) return this.again(fact, checked);
            if (!fact.unreachable) throw new CommitmentDecisionError('notUnreachable');
            const [saved] = await ctxQuery<Array<{ decidedAt: Date }>>(
                this.connection,
                txCtx,
                `WITH upd AS (UPDATE contract_commitment_fact SET "decisionResolution" = $2, "decisionReason" = $3,
                    "decidedAt" = now(), "decidedByUserId" = $4, "updatedAt" = now()
                  WHERE "commitmentId" = $1 RETURNING "decidedAt") SELECT "decidedAt" FROM upd`,
                [id, checked.resolution, checked.reason, ctx.activeUserId ?? null],
            );
            return { ...checked, decidedAt: saved.decidedAt };
        });
    }

    // The same decision twice is the answer already given; another one is refused, the first stands.
    private again(fact: LockedFact, checked: CheckedDecision): RecordedDecision {
        if (
            fact.decisionResolution !== checked.resolution ||
            fact.decisionReason !== checked.reason
        ) {
            throw new CommitmentDecisionError('alreadyDecided');
        }
        return {
            resolution: fact.decisionResolution,
            reason: fact.decisionReason,
            decidedAt: fact.decidedAt as Date,
        };
    }

    private async assertVisible(ctx: RequestContext, commitmentId: number): Promise<void> {
        const [row] = await ctxQueryBounded<{ contractId: number }>(
            this.connection,
            ctx,
            `SELECT "contractId" FROM contract_commitment WHERE id = $1`,
            [commitmentId],
            1,
        );
        if (!row || !(await this.contracts.findVisible(ctx, row.contractId))) {
            throw new CommitmentDecisionError('notFound');
        }
    }
}
