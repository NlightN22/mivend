import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { rolledForward } from '../effective-date.rules';
import { Territory } from '../entities/territory.entity';
import { TerritoryProductRule } from '../entities/territory-product-rule.entity';
import type { TerritoryTransferRequest } from '../entities/territory-transfer-request.entity';
import { ProductRangeService } from './product-range.service';
import { ProductSliceService } from './product-slice.service';
import {
    ProductTransferPlanService,
    type ProductTransferPlan,
} from './product-transfer-plan.service';
import { describeBlockers, sameProducts, type RulePlan } from './product-transfer-rules';

export type ProductMoveCheck =
    | { problems: string[] }
    | { problems: []; day: string; plan: ProductTransferPlan };

// The caller holds the channel lock inside a transaction; both territories change in it or neither does.
@Injectable()
export class ProductTransferApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: ProductTransferPlanService,
        private readonly ranges: ProductRangeService,
        private readonly slices: ProductSliceService,
    ) {}

    // The day of now and the plan on it; the products must still be the ones of the request.
    async check(ctx: RequestContext, row: TerritoryTransferRequest): Promise<ProductMoveCheck> {
        const repo = this.connection.getRepository(ctx, Territory);
        const from = await repo.findOneBy({ id: row.fromTerritoryId });
        const to = await repo.findOneBy({ id: row.toTerritoryId });
        const move = row.productMove;
        if (!move || !from || !to || from.status !== 'active' || to.status !== 'active') {
            return { problems: ['Both territories must be active'] };
        }
        const day = rolledForward(row.effectiveDate, await this.plans.boundary(ctx, from, to));
        const plan = await this.plans.plan(ctx, from, to, move.selection, day);
        if (plan.blockers.length > 0) return { problems: [describeBlockers(plan.blockers)] };
        if (!sameProducts(move.productIds, plan.productIds)) {
            return { problems: ['The products of the range changed since the request was made'] };
        }
        return { problems: [], day, plan };
    }

    // Returns what stops the move; nothing is written when there is a problem.
    async move(ctx: RequestContext, row: TerritoryTransferRequest): Promise<string[]> {
        const checked = await this.check(ctx, row);
        if (!('plan' in checked)) return checked.problems;
        // The request keeps the day the move really starts on.
        row.effectiveDate = checked.day;
        // The source goes first: the uniqueness constraint holds after every statement.
        await this.write(ctx, row.fromTerritoryId, checked.plan.source, checked.day);
        await this.write(ctx, row.toTerritoryId, checked.plan.target, checked.day);
        return [];
    }

    private async write(
        ctx: RequestContext,
        territoryId: number,
        change: RulePlan,
        day: string,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, TerritoryProductRule);
        for (const closed of change.closed) {
            await repo.update({ id: closed.id }, { validTo: closed.validTo });
        }
        await repo.save(
            change.added.map(rule => new TerritoryProductRule({ territoryId, ...rule })),
        );
        await this.ranges.rebuild(ctx, territoryId, change.rows, day);
        await this.slices.refresh(ctx, territoryId, null);
    }
}
