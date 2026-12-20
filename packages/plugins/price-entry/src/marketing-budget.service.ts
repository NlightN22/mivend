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
import { BUDGET_MEASURE_KEY } from './marketing-budget-exclusion';
import { MarketingBudgetNotice } from './marketing-budget-notice';
import { OrderDiscountService } from './order-discount.service';

interface Claim {
    activity: MarketingActivity;
    document: string;
    amount: number;
}

// One lock for every budget: a recalculated order can bring in further activities, so per-activity locks could deadlock.
const BUDGET_LOCK = 'marketing-budget';

@Injectable()
export class MarketingBudgetService {
    // What check() found room for, waiting for the transition it belongs to.
    private readonly pending = new WeakMap<Order, Claim[]>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly orderService: OrderService,
        private readonly orderDiscounts: OrderDiscountService,
        private readonly notice: MarketingBudgetNotice,
        private readonly registry: DiscountRegistryService,
    ) {}

    // Takes off the order every activity it does not fit into; true when that made the order dearer.
    async check(ctx: RequestContext, order: Order): Promise<boolean> {
        if (isCopy(order)) return false;
        const repo = this.connection.getRepository(ctx, MarketingBudgetConsumption);
        const hadRefused =
            (await repo.countBy({ orderId: Number(order.id), status: 'refused' })) > 0;
        await this.forget(ctx, order.id);
        const refused = new Set<string>();
        const first = await this.claims(ctx, order, refused);
        if (first.length === 0 && !hadRefused) return false;
        return withAggregateLock(this.connection, ctx, BUDGET_LOCK, async txCtx => {
            let claims = first;
            // Without a refused activity another one may win a line, so measure until all that win fit.
            for (;;) {
                const over: Claim[] = [];
                for (const claim of claims) {
                    if (!(await this.fits(txCtx, claim))) over.push(claim);
                }
                if (over.length === 0) break;
                for (const claim of over) {
                    await this.refuse(txCtx, Number(order.id), claim);
                    refused.add(claim.document);
                }
                claims = await this.claims(txCtx, order, refused);
            }
            this.pending.set(order, claims);
            if (refused.size === 0 && !hadRefused) return false;
            const before = order.totalWithTax;
            this.orderDiscounts.forget(order);
            // A copied context starts a fresh price memo, so the lines are priced without the refused activity.
            await this.orderService.applyPriceAdjustments(txCtx.copy(), order, order.lines);
            return order.totalWithTax > before;
        });
    }

    // After a passed check(), in the same transaction, which still holds the lock.
    async book(ctx: RequestContext, order: Order): Promise<void> {
        const repo = this.connection.getRepository(ctx, MarketingBudgetConsumption);
        for (const { activity, amount } of this.pending.get(order) ?? []) {
            const activityId = Number(activity.id);
            await repo.save(
                new MarketingBudgetConsumption({
                    activityId,
                    orderId: Number(order.id),
                    amount,
                    status: 'reserved',
                }),
            );
            const consumed = await this.taken(ctx, activityId);
            if (consumed >= (activity.budget as number)) {
                await this.exhausted(ctx, activityId, consumed);
            }
        }
        this.pending.delete(order);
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

    // What the order takes from each budgeted activity when the given documents are not offered to it.
    private async claims(
        ctx: RequestContext,
        order: Order,
        without: Set<string>,
    ): Promise<Claim[]> {
        const memo = new LookupMemo();
        memo.set(BUDGET_MEASURE_KEY, new Set(without));
        const traces = await this.orderDiscounts.traceFor(ctx, order, memo);
        const amounts = budgetAmounts(order, traces);
        if (amounts.size === 0) return [];
        const entries = await this.registry.idsByRuleErpId(ctx, [...amounts.keys()]);
        if (entries.size === 0) return [];
        const activities = await findBounded(
            this.connection.getRepository(ctx, MarketingActivity),
            {
                where: { registryEntryId: In([...entries.keys()]), budget: Not(IsNull()) },
                order: { id: 'ASC' },
            },
            KEYSET_CEILING,
        );
        return activities.map(activity => {
            const document = entries.get(activity.registryEntryId) ?? '';
            return { activity, document, amount: amounts.get(document) ?? 0 };
        });
    }

    private async taken(ctx: RequestContext, activityId: number): Promise<number> {
        const repo = this.connection.getRepository(ctx, MarketingBudgetConsumption);
        return Number((await repo.sum('amount', { activityId, status: 'reserved' })) ?? 0);
    }

    // Never past the budget: the whole amount fits or the order gets none of it.
    private async fits(ctx: RequestContext, { activity, amount }: Claim): Promise<boolean> {
        const taken = await this.taken(ctx, Number(activity.id));
        return taken + amount <= (activity.budget as number);
    }

    private async refuse(ctx: RequestContext, orderId: number, claim: Claim): Promise<void> {
        const activityId = Number(claim.activity.id);
        await this.connection.getRepository(ctx, MarketingBudgetConsumption).save(
            new MarketingBudgetConsumption({
                activityId,
                orderId,
                amount: claim.amount,
                status: 'refused',
            }),
        );
        await this.exhausted(ctx, activityId, await this.taken(ctx, activityId));
    }

    // Once per activity; read again under the lock.
    private async exhausted(
        ctx: RequestContext,
        activityId: number,
        consumed: number,
    ): Promise<void> {
        const activities = this.connection.getRepository(ctx, MarketingActivity);
        const activity = await activities.findOneOrFail({ where: { id: activityId } });
        if (activity.budgetExhaustedAt) return;
        await activities.update({ id: activityId }, { budgetExhaustedAt: new Date() });
        await this.notice.exhausted(ctx, activity, consumed);
    }
}

// ERP orders carry the ERP's prices and a synced replica was confirmed where it was placed.
function isCopy(order: Order): boolean {
    const fields = order.customFields as { isExternal?: boolean; sourceOrderId?: string | null };
    return !!fields.isExternal || !!fields.sourceOrderId;
}
