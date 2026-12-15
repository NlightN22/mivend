import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    ActiveOrderService,
    Order,
    OrderLine,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { ctxQuery } from 'shared';

import {
    appliedBenefits,
    MAX_BENEFITS,
    type AppliedBenefit,
    type CartBenefits,
    type NextBenefit,
    type WinnerGroup,
} from './applied-benefits';
import { ClientTermsReadService, OWN_COUNTERPARTY, SHOWN } from './client-terms-read.service';
import { LookupMemo } from './lookup-memo';
import { quantitySteps } from './next-benefit';
import { OrderDiscountService } from './order-discount.service';
import type { PublishedSource } from './price-explanation';
import { PriceResolutionService } from './price-resolution.service';
import { PriceTraceCollector, toLineTrace, type LineTrace } from './price-trace';

const MAX_INT4 = 2_147_483_647;
// Hints only, so a very large cart simply stops getting more of them.
const MAX_CONFIRMATIONS = 60;

@Injectable()
export class CartBenefitsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly activeOrders: ActiveOrderService,
        private readonly orderDiscounts: OrderDiscountService,
        private readonly prices: PriceResolutionService,
        private readonly terms: ClientTermsReadService,
    ) {}

    // Takes no id: only the caller's own active order is ever priced.
    async forActiveOrder(ctx: RequestContext): Promise<CartBenefits> {
        const empty = { applied: [], next: [] };
        if (!ctx.activeUserId) return empty;
        const active = await this.activeOrders.getActiveOrder(ctx, undefined);
        if (!active) return empty;
        const order = await this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: active.id }, relations: ['lines'] });
        if (!order?.lines.length) return empty;
        const traces = await this.orderDiscounts.traceFor(ctx, order);
        const groups = [...traces.values()].map(t => ({
            kind: t.winner?.kind ?? 'none',
            ruleId: t.winner?.ruleId ?? null,
            percent: t.percent,
            lineCount: 1,
        }));
        const counterparty = await this.terms.counterpartyOf(ctx);
        return {
            applied: appliedBenefits(groups, await this.sources(ctx, groups, counterparty)),
            next: await this.nextSteps(ctx, order, traces, counterparty),
        };
    }

    // Stored decisions of a placed order of the caller's own counterparty; anything else answers empty.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<AppliedBenefit[]> {
        const id = String(orderId);
        if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > MAX_INT4) return [];
        const counterparty = await this.terms.counterpartyOf(ctx);
        if (!counterparty) return [];
        const groups = await ctxQuery<WinnerGroup[]>(
            this.connection,
            ctx,
            `WITH latest AS (
                SELECT DISTINCT ON (t."orderLineId") t."kind", t."ruleId", t."percent"
                  FROM "order" o
                  JOIN customer cu ON cu."id" = o."customerId"
                  JOIN price_decision_trace t ON t."orderId" = o."id"
                  JOIN order_line ol ON ol."id" = t."orderLineId" AND ol."orderId" = o."id"
                 WHERE o."id" = $1::int
                   AND COALESCE(o."customFieldsCounterpartyid", cu."customFieldsCounterpartyid")::text = $2
                 ORDER BY t."orderLineId", t."confirmationNo" DESC
             )
             SELECT "kind", "ruleId", "percent", count(*)::int AS "lineCount"
               FROM latest WHERE "percent" > 0
              GROUP BY "kind", "ruleId", "percent"
              ORDER BY "percent" DESC, "ruleId" LIMIT ${MAX_BENEFITS}`,
            [id, counterparty],
        );
        return appliedBenefits(groups, await this.sources(ctx, groups, counterparty));
    }

    private async sources(
        ctx: RequestContext,
        groups: WinnerGroup[],
        counterparty: string | null,
    ): Promise<Map<string, PublishedSource>> {
        const ruleIds = [
            ...new Set(groups.flatMap(g => (g.kind === 'grant' && g.ruleId ? [g.ruleId] : []))),
        ];
        if (!counterparty || ruleIds.length === 0) return new Map();
        const rows = await ctxQuery<Array<PublishedSource & { ruleErpId: string }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT ON (e."ruleErpId") e."ruleErpId", e."number", e."title"
               FROM discount_registry_entry e
              WHERE e."ruleErpId" = ANY($2::text[]) AND ${SHOWN} AND ${OWN_COUNTERPARTY}
              ORDER BY e."ruleErpId", e."id" DESC LIMIT ${MAX_BENEFITS}`,
            [counterparty, ruleIds.slice(0, MAX_BENEFITS)],
        );
        return new Map(rows.map(r => [r.ruleErpId, { number: r.number, title: r.title }]));
    }

    // A term of special terms or of a marketing activity is internal until it is published.
    private async isShownRule(
        ctx: RequestContext,
        ruleId: string,
        counterparty: string | null,
    ): Promise<boolean> {
        if (!counterparty) return false;
        const rows = await ctxQuery<unknown[]>(
            this.connection,
            ctx,
            `SELECT 1 FROM discount_registry_entry e
              WHERE e."ruleErpId" = $2 AND e."status" = 'materialized' AND e."benefitType" <> 'markup'
                AND CASE WHEN EXISTS (SELECT 1 FROM marketing_activity m WHERE m."registryEntryId" = e."id")
                    THEN EXISTS (SELECT 1 FROM marketing_activity m WHERE m."registryEntryId" = e."id"
                                    AND m."publishedToClient" AND (m."scope" = 'all' OR (${OWN_COUNTERPARTY})))
                    ELSE e."publishedToClient" AND ${OWN_COUNTERPARTY} END
              LIMIT 1`,
            [counterparty, ruleId],
        );
        return rows.length > 0;
    }

    private async nextSteps(
        ctx: RequestContext,
        order: Order,
        traces: Map<string, LineTrace>,
        counterparty: string | null,
    ): Promise<NextBenefit[]> {
        const memo = new LookupMemo();
        await this.prices.preload(ctx, order, memo);
        const total = order.lines.reduce((sum, l) => sum + l.linePriceWithTax, 0);
        const next: NextBenefit[] = [];
        let budget = MAX_CONFIRMATIONS;
        for (const line of order.lines) {
            const trace = traces.get(String(line.id));
            if (!trace || budget <= 0) continue;
            const step = await this.confirmedStep(ctx, order, line, trace, total, memo, {
                spend: () => {
                    budget -= 1;
                    return budget >= 0;
                },
                offerable: ruleId => this.isShownRule(ctx, ruleId, counterparty),
            });
            if (step) next.push(step);
        }
        return next;
    }

    private async confirmedStep(
        ctx: RequestContext,
        order: Order,
        line: OrderLine,
        trace: LineTrace,
        total: number,
        memo: LookupMemo,
        hint: { spend: () => boolean; offerable: (ruleId: string) => Promise<boolean> },
    ): Promise<NextBenefit | null> {
        const variantId = String(line.productVariantId);
        const { weight } = await this.prices.getVariantFacetsAndWeight(ctx, variantId, memo);
        const unitPrice = line.quantity > 0 ? line.linePriceWithTax / line.quantity : 0;
        for (const add of quantitySteps(trace, { weightKg: weight, unitPrice })) {
            if (!hint.spend()) return null;
            const collector = new PriceTraceCollector();
            const { customerPrice } = await this.prices.resolve(
                ctx,
                variantId,
                {
                    order,
                    quantity: line.quantity + add,
                    documentAmount: total + Math.round(add * unitPrice),
                },
                { memo, trace: collector },
            );
            const after = toLineTrace(collector, customerPrice);
            const percent = after?.percent ?? 0;
            if (after && after.customerPrice < trace.customerPrice && percent > 0) {
                const { winner } = after;
                if (winner?.kind === 'grant' && !(await hint.offerable(winner.ruleId))) continue;
                return { orderLineId: String(line.id), addQuantity: add, percent };
            }
        }
        return null;
    }
}
