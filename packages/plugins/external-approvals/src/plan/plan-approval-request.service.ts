import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SalesPlanLifecycleService, planLockKey } from '@mivend/plugin-sales-planning';
import { randomUUID } from 'crypto';
import { ctxQuery, withAggregateLock } from 'shared';

import { ExternalPlanApprovalRequest } from '../entities/external-plan-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { PlanFactsService } from './plan-facts.service';
import { buildPlanRequestBody } from './plan-request-body';

export type EnsurePlanRequestResult = 'created' | 'unchanged' | 'skipped' | 'returned';

const SWEEP_BATCH = 100;
const SWEEP_MIN_AGE_MS = 60_000;

// Only writes the outbox row; a plan that cannot be described to the service goes back to its author at once.
@Injectable()
export class PlanApprovalRequestService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: PlanFactsService,
        private readonly lifecycle: SalesPlanLifecycleService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async ensureRequested(
        ctx: RequestContext,
        versionId: number,
    ): Promise<EnsurePlanRequestResult> {
        const planId = await this.planIdOf(ctx, versionId);
        if (planId === null) return 'skipped';
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const loaded = await this.facts.load(txCtx, versionId);
            if (loaded.kind === 'skipped') {
                if (loaded.reason !== 'no-owner') return 'skipped';
                return this.returnToAuthor(txCtx, versionId);
            }
            const body = buildPlanRequestBody(loaded.facts, {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            });
            const result = await this.connection
                .getRepository(txCtx, ExternalPlanApprovalRequest)
                .createQueryBuilder()
                .insert()
                .values({
                    uuid: randomUUID(),
                    versionId,
                    versionUuid: loaded.facts.versionUuid,
                    versionNumber: loaded.facts.versionNumber,
                    requestBody: body as never,
                    idempotencyKey: randomUUID(),
                    status: 'queued',
                    nextRetryAt: new Date(),
                })
                .orIgnore()
                .execute();
            return Array.isArray(result.raw) && result.raw.length > 0 ? 'created' : 'unchanged';
        });
    }

    // Submitted versions whose event was lost; the unique version row makes a repeat harmless.
    async sweep(ctx: RequestContext): Promise<number> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT v.id FROM sales_plan_version v
              WHERE v.status = 'submitted' AND v."submittedAt" < $1
                AND NOT EXISTS (SELECT 1 FROM external_plan_approval_request r WHERE r."versionId" = v.id)
              ORDER BY v.id LIMIT ${SWEEP_BATCH}`,
            [new Date(Date.now() - SWEEP_MIN_AGE_MS)],
        );
        let created = 0;
        for (const row of rows) {
            if ((await this.ensureRequested(ctx, row.id)) === 'created') created += 1;
        }
        return created;
    }

    private async returnToAuthor(ctx: RequestContext, versionId: number): Promise<'returned'> {
        const [version] = await ctxQuery<Array<{ versionNumber: number }>>(
            this.connection,
            ctx,
            `SELECT "versionNumber" FROM sales_plan_version WHERE id = $1`,
            [versionId],
        );
        await this.lifecycle.applyDecision(ctx, {
            versionId,
            entityVersion: version.versionNumber,
            outcome: 'returned',
            decidedBy: 'external-approvals: the plan owner has no ERP id',
        });
        return 'returned';
    }

    private async planIdOf(ctx: RequestContext, versionId: number): Promise<number | null> {
        const [row] = await ctxQuery<Array<{ planId: number }>>(
            this.connection,
            ctx,
            `SELECT "planId" FROM sales_plan_version WHERE id = $1`,
            [versionId],
        );
        return row?.planId ?? null;
    }
}
