import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Territory,
    TerritoryRangeChangeService,
    type RangeChangeSummary,
} from '@mivend/plugin-territories';
import { findBounded } from 'shared';

import { SalesPlanRangeDismissal } from './entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import {
    RangeChangesNotAcknowledgedError,
    storedAcknowledgements,
    unacknowledged,
} from './range-change-ack.rules';

const COVERING = ['draft', 'submitted', 'approved', 'superseded'];

// Range changes that took responsibility from a primary territory since its plan was made, until answered.
@Injectable()
export class SalesPlanRangeAckService {
    private readonly memo = new WeakMap<
        RequestContext,
        Map<number, Promise<RangeChangeSummary[]>>
    >();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly changes: TerritoryRangeChangeService,
    ) {}

    // Read once per plan and request: a fact read or the card asks several times.
    pending(ctx: RequestContext, plan: SalesPlan): Promise<RangeChangeSummary[]> {
        const perRequest = this.memo.get(ctx) ?? new Map<number, Promise<RangeChangeSummary[]>>();
        this.memo.set(ctx, perRequest);
        const known = perRequest.get(plan.id as number);
        if (known) return known;
        const read = this.load(ctx, plan);
        perRequest.set(plan.id as number, read);
        return read;
    }

    // Past the per-request memory: for a decision taken under the plan lock.
    fresh(ctx: RequestContext, plan: SalesPlan): Promise<RangeChangeSummary[]> {
        return this.load(ctx, plan);
    }

    forget(ctx: RequestContext, planId: number): void {
        this.memo.get(ctx)?.delete(planId);
    }

    private async load(ctx: RequestContext, plan: SalesPlan): Promise<RangeChangeSummary[]> {
        if (plan.territoryId === null) return [];
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: plan.territoryId });
        if (!territory || territory.type === 'product') return [];
        const versions = await findBounded(
            this.connection.getRepository(ctx, SalesPlanVersion),
            { where: { planId: plan.id as number } },
            1_000,
        );
        const dismissed = await findBounded(
            this.connection.getRepository(ctx, SalesPlanRangeDismissal),
            { where: { planId: plan.id as number } },
            10_000,
        );
        const covered = [
            ...versions
                .filter(version => COVERING.includes(version.status))
                .flatMap(version => version.acknowledgedRangeChanges),
            ...dismissed.map(row => row.changeUuid),
        ];
        return this.changes.summaries(
            ctx,
            plan.territoryId,
            plan.createdAt,
            plan.periodEnd,
            covered,
        );
    }

    // Under the plan lock: refuses a submit that leaves a change out, then keeps the acknowledgement on the revision.
    async acknowledge(
        ctx: RequestContext,
        plan: SalesPlan,
        version: SalesPlanVersion,
        acknowledged: readonly string[],
    ): Promise<void> {
        const pending = await this.load(ctx, plan);
        const missing = unacknowledged(pending, acknowledged);
        if (missing.length > 0) throw new RangeChangesNotAcknowledgedError(missing);
        if (pending.length === 0) return;
        await this.connection.getRepository(ctx, SalesPlanVersion).update(
            { id: version.id as number },
            {
                acknowledgedRangeChanges: storedAcknowledgements(
                    version.acknowledgedRangeChanges,
                    pending,
                    acknowledged,
                ),
            },
        );
        this.memo.get(ctx)?.delete(plan.id as number);
    }
}
