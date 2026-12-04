import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanCancellation } from './entities/sales-plan-cancellation.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { assertTransition } from './plan-version-machine';
import { planLockKey } from './sales-plan.service';
import type { DecisionOutcome } from './types';

const MAX_COMMENT = 2_000;
export const CANCELLATION_ENDED_COMMENT = 'cancelled by the approvals service';
export const STALE_COMMENT = 'the effective version of the plan changed';

export type CancellationDecisionResult =
    | { applied: true }
    | { applied: false; reason: 'not-pending' | 'stale-revision' | 'stale-version' };

// Results of the approvals service move a cancellation, under the plan lock.
@Injectable()
export class SalesPlanCancellationDecisionService {
    constructor(private readonly connection: TransactionalConnection) {}

    async applyDecision(
        ctx: RequestContext,
        input: {
            cancellationId: number;
            revision: number;
            outcome: DecisionOutcome;
            comment: string | null;
            decidedBy: string;
            auto: boolean;
        },
    ): Promise<CancellationDecisionResult> {
        const found = await this.connection
            .getRepository(ctx, SalesPlanCancellation)
            .findOneBy({ id: input.cancellationId });
        if (!found) {
            throw new EntityNotFoundError('SalesPlanCancellation', String(input.cancellationId));
        }
        return withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanCancellation);
            const row = await repo.findOneByOrFail({ id: input.cancellationId });
            if (row.status !== 'pending') return { applied: false, reason: 'not-pending' };
            if (row.revision !== input.revision) {
                return { applied: false, reason: 'stale-revision' };
            }
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: row.planId });
            row.decidedAt = new Date();
            row.decidedBy = input.decidedBy.slice(0, 250);
            row.auto = input.auto;
            const stale = input.outcome === 'approved' && plan.effectiveVersionId !== row.versionId;
            if (stale) {
                row.status = 'stale';
                row.comment = STALE_COMMENT;
            } else {
                row.status = input.outcome === 'cancelled' ? 'returned' : input.outcome;
                const comment =
                    input.outcome === 'cancelled' ? CANCELLATION_ENDED_COMMENT : input.comment;
                row.comment = comment ? comment.slice(0, MAX_COMMENT) : null;
            }
            await repo.save(row);
            if (stale) return { applied: false, reason: 'stale-version' };
            if (row.status === 'approved') await this.cancelEffective(txCtx, plan, row.versionId);
            return { applied: true };
        });
    }

    private async cancelEffective(
        ctx: RequestContext,
        plan: SalesPlan,
        versionId: number,
    ): Promise<void> {
        const versions = this.connection.getRepository(ctx, SalesPlanVersion);
        const version = await versions.findOneByOrFail({ id: versionId });
        assertTransition(version.status, 'cancelled');
        version.status = 'cancelled';
        await versions.save(version);
        plan.effectiveVersionId = null;
        await this.connection.getRepository(ctx, SalesPlan).save(plan);
    }
}
