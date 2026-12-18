import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanPart } from './entities/sales-plan-part.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { companyAnchors, toPartLine } from './part-rules';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { planLockKey } from './sales-plan.service';
import { PLAN_LINE_CEILING, type DecisionOutcome } from './types';

const PARTS_CEILING = 20_000;
const MAX_COMMENT = 2_000;
export const CANCELLED_COMMENT = 'cancelled by the approvals service';

export type PartDecisionResult =
    | { applied: true }
    | { applied: false; reason: 'not-submitted' | 'stale-revision' };

// Results of the approvals service move a part; only a part that is waiting, in the revision that was sent, takes one.
@Injectable()
export class SalesPlanPartDecisionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lifecycle: SalesPlanLifecycleService,
    ) {}

    // A cancelled result for the revision that was sent means the service ended the request: the part goes back to its author.
    async applyDecision(
        ctx: RequestContext,
        input: {
            partId: number;
            revision: number;
            outcome: DecisionOutcome;
            comment: string | null;
            decidedBy: string;
        },
    ): Promise<PartDecisionResult> {
        const found = await this.connection
            .getRepository(ctx, SalesPlanPart)
            .findOneBy({ id: input.partId });
        if (!found) throw new EntityNotFoundError('SalesPlanPart', String(input.partId));
        return withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanPart);
            const part = await repo.findOneByOrFail({ id: input.partId });
            if (part.status !== 'submitted') return { applied: false, reason: 'not-submitted' };
            if (part.revision !== input.revision)
                return { applied: false, reason: 'stale-revision' };
            const cancelled = input.outcome === 'cancelled';
            part.status = cancelled ? 'returned' : input.outcome;
            part.decidedAt = new Date();
            part.decidedBy = input.decidedBy.slice(0, 250);
            const comment = cancelled ? CANCELLED_COMMENT : input.comment;
            part.returnComment = comment ? comment.slice(0, MAX_COMMENT) : null;
            await repo.save(part);
            if (input.outcome === 'approved') await this.approveVersionIfComplete(txCtx, part);
            return { applied: true };
        });
    }

    // The plan version is approved when every top line has an approved part.
    private async approveVersionIfComplete(
        ctx: RequestContext,
        part: SalesPlanPart,
    ): Promise<void> {
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: part.versionId } },
            PLAN_LINE_CEILING,
        );
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanPart),
            { where: { versionId: part.versionId } },
            PARTS_CEILING,
        );
        const approved = new Set(
            rows.filter(r => r.status === 'approved').map(r => r.anchorLineId),
        );
        const tops = lines.filter(line => line.parentLineId === null);
        const companies = companyAnchors(tops.map(toPartLine));
        if (!tops.every(top => approved.has(companies.get(top.id as number) ?? (top.id as number))))
            return;
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: part.versionId });
        await this.lifecycle.submit(ctx, part.versionId, {
            method: 'manual',
            filters: {},
            baseline: null,
        });
        await this.lifecycle.applyDecision(ctx, {
            versionId: part.versionId,
            entityVersion: version.versionNumber,
            outcome: 'approved',
            decidedBy: 'external approvals',
        });
    }
}
