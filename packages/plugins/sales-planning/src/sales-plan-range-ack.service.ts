import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Territory,
    TerritoryRangeChangeService,
    type RangeChangeSummary,
} from '@mivend/plugin-territories';
import { findBounded } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import {
    RangeChangesNotAcknowledgedError,
    storedAcknowledgements,
    unacknowledged,
} from './range-change-ack.rules';

const COVERING = ['draft', 'submitted', 'approved', 'superseded'];

// Range changes that took responsibility from a primary territory since its plan was made, until a revision covers them.
@Injectable()
export class SalesPlanRangeAckService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly changes: TerritoryRangeChangeService,
    ) {}

    async pending(ctx: RequestContext, plan: SalesPlan): Promise<RangeChangeSummary[]> {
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
        const covered = versions
            .filter(version => COVERING.includes(version.status))
            .flatMap(version => version.acknowledgedRangeChanges);
        return this.changes.summaries(ctx, plan.territoryId, plan.createdAt, covered);
    }

    // Under the plan lock: refuses a submit that leaves a change out, then keeps the acknowledgement on the revision.
    async acknowledge(
        ctx: RequestContext,
        plan: SalesPlan,
        version: SalesPlanVersion,
        acknowledged: readonly string[],
    ): Promise<void> {
        const pending = await this.pending(ctx, plan);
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
    }
}
