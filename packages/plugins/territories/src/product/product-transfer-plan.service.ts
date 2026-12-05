import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { MAX_RULES_PER_TERRITORY } from 'shared';
import type { ProductRuleFilter, StoredRule } from 'shared';

import { EffectiveDateService } from '../effective-date.service';
import type { Territory } from '../entities/territory.entity';
import {
    MAX_CONFLICT_GROUPS,
    MAX_EFFECTIVE_PRODUCTS,
    MAX_PAIRS_PER_TERRITORY,
} from './product-limits';
import { covers, type ProductPeriods } from './product-transfer-periods';
import type { ProductConflictDto } from './product-rule-types';
import { ProductRangeService } from './product-range.service';
import {
    openRuleCount,
    planTransferRules,
    rangeBlockers,
    selectionRows,
    type RulePlan,
} from './product-transfer-rules';
import { ProductTransferSqlService } from './product-transfer-sql.service';
import type { TransferBlocker } from './product-transfer-types';

export interface ProductTransferPlan {
    productIds: number[];
    source: RulePlan;
    target: RulePlan;
    blockers: TransferBlocker[];
    conflicts: ProductConflictDto[];
}

// What a product transfer from `day` would change on both sides and what stops it; reads only.
@Injectable()
export class ProductTransferPlanService {
    constructor(
        private readonly sql: ProductTransferSqlService,
        private readonly ranges: ProductRangeService,
        private readonly dates: EffectiveDateService,
    ) {}

    // The later of the two product boundaries: no approved period of either side or of their customers changes.
    async boundary(ctx: RequestContext, from: Territory, to: Territory): Promise<string> {
        const source = await this.dates.productBoundary(ctx, from, null);
        const target = await this.dates.productBoundary(ctx, to, null);
        return source > target ? source : target;
    }

    async plan(
        ctx: RequestContext,
        from: Territory,
        to: Territory,
        selection: readonly ProductRuleFilter[],
        day: string,
    ): Promise<ProductTransferPlan> {
        const fromId = Number(from.id);
        const toId = Number(to.id);
        const moved = await this.sql.selected(ctx, fromId, selectionRows(selection, day), day);
        const sourceStored = await this.sql.stored(ctx, fromId, day);
        const targetExpected = await this.sql.expected(ctx, toId, fromId, moved, day);
        const source = await this.side(
            ctx,
            await this.sql.rules(ctx, fromId, day),
            selection,
            day,
            'source',
            after => [...moved].some(id => after.has(id)),
        );
        const target = await this.side(
            ctx,
            await this.sql.rules(ctx, toId, day),
            selection,
            day,
            'target',
            after => [...moved].some(id => !covers(after.get(id), targetExpected.get(id))),
        );
        const blockers = rangeBlockers({
            moved,
            sourceStored,
            sourceAfter: source.after,
            targetExpected,
            targetAfter: target.after,
        });
        const rules = Math.max(
            openRuleCount(source.plan.rows, day),
            openRuleCount(target.plan.rows, day),
        );
        if (rules > MAX_RULES_PER_TERRITORY) blockers.push({ code: 'rules_limit', count: rules });
        let conflicts: ProductConflictDto[] = [];
        if (moved.size > 0) {
            if (target.after.size > MAX_EFFECTIVE_PRODUCTS) {
                blockers.push({ code: 'products_limit', count: target.after.size });
            } else {
                const measure = await this.ranges.measure(ctx, toId, target.plan.rows, day);
                if (measure.pairs > MAX_PAIRS_PER_TERRITORY) {
                    blockers.push({ code: 'pairs_limit', count: measure.pairs });
                }
                // The source loses the moved products in the same transaction, so it is no conflict.
                const found = await this.ranges.conflicts(ctx, toId, target.plan.rows, day, fromId);
                if (found.total > 0) blockers.push({ code: 'conflicts', count: found.total });
                conflicts = found.items.slice(0, MAX_CONFLICT_GROUPS);
            }
        }
        return {
            productIds: [...moved].sort((a, b) => a - b),
            source: source.plan,
            target: target.plan,
            blockers,
            conflicts,
        };
    }

    // Closing the repeated opposite rules may be enough; the new rules are added only when it is not.
    private async side(
        ctx: RequestContext,
        stored: readonly StoredRule[],
        selection: readonly ProductRuleFilter[],
        day: string,
        side: 'source' | 'target',
        needsRules: (after: ProductPeriods) => boolean,
    ): Promise<{ plan: RulePlan; after: ProductPeriods }> {
        let plan = planTransferRules(stored, selection, day, side, false);
        let after = await this.sql.effective(ctx, plan.rows, day);
        if (needsRules(after)) {
            plan = planTransferRules(stored, selection, day, side, true);
            after = await this.sql.effective(ctx, plan.rows, day);
        }
        return { plan, after };
    }
}
