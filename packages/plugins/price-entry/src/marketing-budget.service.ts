import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, OrderService, RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, KEYSET_CEILING, withAggregateLock } from 'shared';
import { In, IsNull, Not } from 'typeorm';

import { DiscountRegistryService } from './discount-registry.service';
import { LookupMemo } from './lookup-memo';
import { MarketingActivity } from './marketing-activity.entity';
import { budgetAmounts } from './marketing-budget-amounts';
import { MarketingBudgetConsumption } from './marketing-budget-consumption.entity';
import { BUDGET_IGNORE_KEY } from './marketing-budget-exclusion';
import { MarketingBudgetNotice } from './marketing-budget-notice';
import { OrderDiscountService } from './order-discount.service';

interface Claim {
    activity: MarketingActivity;
    amount: number;
}

@Injectable()
export class MarketingBudgetService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly orderService: OrderService,
        private readonly orderDiscounts: OrderDiscountService,
        private readonly notice: MarketingBudgetNotice,
        private readonly registry: DiscountRegistryService,
    ) {}

    // Books what the confirmed order takes; an activity it does not fit into is taken off the order.
    async confirm(ctx: RequestContext, order: Order): Promise<void> {
        if ((order.customFields as { isExternal?: boolean }).isExternal) return;
        await this.forget(ctx, order.id);
        const memo = new LookupMemo();
        memo.set(BUDGET_IGNORE_KEY, true);
        const traces = await this.orderDiscounts.traceFor(ctx, order, memo);
        const claims = await this.claims(ctx, budgetAmounts(order, traces));
        if (claims.length === 0) return;
        const refused = await this.locked(ctx, claims, 0, async txCtx => {
            let count = 0;
            for (const claim of claims) {
                if (!(await this.book(txCtx, Number(order.id), claim))) count++;
            }
            return count;
        });
        if (refused === 0) return;
        this.orderDiscounts.forget(order);
        // A copied context starts a fresh price memo, so the lines are priced without the refused activity.
        await this.orderService.applyPriceAdjustments(ctx.copy(), order, order.lines);
    }

    // The order is a cart again: nothing is booked until it is confirmed again.
    async forget(ctx: RequestContext, orderId: ID): Promise<void> {
        await this.connection
            .getRepository(ctx, MarketingBudgetConsumption)
            .delete({ orderId: Number(orderId) });
    }

    // Cancellation gives the amount back; a repeat changes nothing.
    async release(ctx: RequestContext, orderId: ID): Promise<void> {
        await this.connection
            .getRepository(ctx, MarketingBudgetConsumption)
            .update({ orderId: Number(orderId), status: 'reserved' }, { status: 'released' });
    }

    // Sorted by id, so concurrent confirmations take the activity locks in one order.
    private async claims(ctx: RequestContext, amounts: Map<string, number>): Promise<Claim[]> {
        if (amounts.size === 0) return [];
        const entries = await this.registry.idsByRuleErpId(ctx, [...amounts.keys()]);
        if (entries.size === 0) return [];
        const activities = await findBounded(
            this.connection.getRepository(ctx, MarketingActivity),
            {
                where: {
                    registryEntryId: In([...entries.keys()]),
                    budget: Not(IsNull()),
                },
                order: { id: 'ASC' },
            },
            KEYSET_CEILING,
        );
        return activities.map(activity => ({
            activity,
            amount: amounts.get(entries.get(activity.registryEntryId) ?? '') ?? 0,
        }));
    }

    private locked<T>(
        ctx: RequestContext,
        claims: Claim[],
        index: number,
        work: (txCtx: RequestContext) => Promise<T>,
    ): Promise<T> {
        if (index === claims.length) return work(ctx);
        const key = `marketing-budget:${String(claims[index].activity.id)}`;
        return withAggregateLock(this.connection, ctx, key, txCtx =>
            this.locked(txCtx, claims, index + 1, work),
        );
    }

    // Under the activity lock. Never past the budget: the whole amount fits or the order gets none of it.
    private async book(ctx: RequestContext, orderId: number, claim: Claim): Promise<boolean> {
        const repo = this.connection.getRepository(ctx, MarketingBudgetConsumption);
        const activities = this.connection.getRepository(ctx, MarketingActivity);
        const activityId = Number(claim.activity.id);
        const activity = await activities.findOneOrFail({ where: { id: activityId } });
        const budget = activity.budget as number;
        const taken = Number((await repo.sum('amount', { activityId, status: 'reserved' })) ?? 0);
        const fits = taken + claim.amount <= budget;
        await repo.save(
            new MarketingBudgetConsumption({
                activityId,
                orderId,
                amount: claim.amount,
                status: fits ? 'reserved' : 'refused',
            }),
        );
        const consumed = fits ? taken + claim.amount : taken;
        if ((!fits || consumed >= budget) && !activity.budgetExhaustedAt) {
            await activities.update({ id: activityId }, { budgetExhaustedAt: new Date() });
            await this.notice.exhausted(ctx, activity, consumed);
        }
        return fits;
    }
}
