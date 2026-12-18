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
    type OrderBenefits,
    type SecuredLine,
    type WinnerGroup,
} from './applied-benefits';
import { ClientTermsReadService, OWN_COUNTERPARTY, SHOWN } from './client-terms-read.service';
import { documentRuleErpId } from './ladder-rules';
import { LookupMemo } from './lookup-memo';
import { quantitySteps } from './next-benefit';
import { OrderDiscountService } from './order-discount.service';
import type { PublishedSource } from './price-explanation';
import { PriceResolutionService } from './price-resolution.service';
import { PriceTraceCollector, toLineTrace, type LineTrace } from './price-trace';
import { QualifyingLinesService } from './qualifying-lines';
import { shownRuleIds } from './rule-publication';

const MAX_INT4 = 2_147_483_647;
const EMPTY: CartBenefits = { applied: [], next: [] };
const DRAFT_STATES = ['Draft', 'AddingItems'];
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
        private readonly qualifying: QualifyingLinesService,
    ) {}

    // Takes no id: only the caller's own active order is ever priced.
    async forActiveOrder(ctx: RequestContext): Promise<CartBenefits> {
        if (!ctx.activeUserId) return EMPTY;
        const active = await this.activeOrders.getActiveOrder(ctx, undefined);
        if (!active) return EMPTY;
        const order = await this.loadOrder(ctx, active.id);
        if (!order?.lines.length) return EMPTY;
        return this.priced(ctx, order, await this.terms.counterpartyOf(ctx));
    }

    // Stored decisions of a placed order of the caller's own counterparty; anything else answers empty.
    async forOrder(ctx: RequestContext, orderId: ID): Promise<AppliedBenefit[]> {
        const counterparty = await this.terms.counterpartyOf(ctx);
        return counterparty ? this.storedApplied(ctx, orderId, counterparty) : [];
    }

    // Staff read of an order the caller has already been cleared to see: a draft is priced now, a placed order keeps its stored decisions.
    async forStaffOrder(ctx: RequestContext, orderId: ID): Promise<OrderBenefits> {
        const none = { ...EMPTY, lines: [] };
        const order = await this.loadOrder(ctx, orderId);
        if (!order) return none;
        const counterparty = await this.orderCounterparty(ctx, order);
        if (!counterparty) return none;
        const lines = await this.securedLines(ctx, order);
        if (DRAFT_STATES.includes(order.state)) {
            return order.lines.length
                ? { ...(await this.priced(ctx, order, counterparty)), lines }
                : none;
        }
        const applied = await this.storedApplied(ctx, order.id, counterparty);
        return { applied, next: [], lines };
    }

    private async securedLines(ctx: RequestContext, order: Order): Promise<SecuredLine[]> {
        // ERP orders are never repriced here, so they have no threshold quantities.
        if ((order.customFields as { isExternal?: boolean })?.isExternal || !order.lines.length)
            return [];
        const lines = await this.qualifying.forOrder(ctx, order);
        return lines.map(l => ({
            orderLineId: l.lineId!,
            orderedQuantity: l.ordered,
            securedQuantity: l.quantity,
        }));
    }

    private loadOrder(ctx: RequestContext, id: ID): Promise<Order | null> {
        return this.connection
            .getRepository(ctx, Order)
            .findOne({ where: { id }, relations: ['lines'] });
    }

    private async orderCounterparty(ctx: RequestContext, order: Order): Promise<string | null> {
        const own = order.customFields?.counterpartyId;
        if (own) return String(own);
        if (!order.customerId) return null;
        const [row] = await ctxQuery<Array<{ id: string | null }>>(
            this.connection,
            ctx,
            `SELECT cu."customFieldsCounterpartyid"::text AS id FROM customer cu WHERE cu."id" = $1 LIMIT 1`,
            [order.customerId],
        );
        return row?.id || null;
    }

    private async priced(
        ctx: RequestContext,
        order: Order,
        counterparty: string | null,
    ): Promise<CartBenefits> {
        const traces = await this.orderDiscounts.traceFor(ctx, order);
        const groups = [...traces.values()].map(t => ({
            kind: t.winner?.kind ?? 'none',
            ruleId: t.winner?.ruleId ?? null,
            percent: t.percent,
            lineCount: 1,
        }));
        return {
            applied: appliedBenefits(groups, await this.sources(ctx, groups, counterparty)),
            next: await this.nextSteps(ctx, order, traces, counterparty),
        };
    }

    private async storedApplied(
        ctx: RequestContext,
        orderId: ID,
        counterparty: string,
    ): Promise<AppliedBenefit[]> {
        const id = String(orderId);
        if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > MAX_INT4) return [];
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
        const winners = [
            ...new Set(groups.flatMap(g => (g.kind === 'grant' && g.ruleId ? [g.ruleId] : []))),
        ];
        const ruleIds = [...new Set(winners.map(documentRuleErpId))];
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
        const byDocument = new Map(
            rows.map(r => [r.ruleErpId, { number: r.number, title: r.title }]),
        );
        return new Map(
            winners.flatMap(id => {
                const source = byDocument.get(documentRuleErpId(id));
                return source ? [[id, source] as const] : [];
            }),
        );
    }

    private async nextSteps(
        ctx: RequestContext,
        order: Order,
        traces: Map<string, LineTrace>,
        counterparty: string | null,
    ): Promise<NextBenefit[]> {
        const memo = new LookupMemo();
        await this.prices.preload(ctx, order, memo);
        const next: NextBenefit[] = [];
        let budget = MAX_CONFIRMATIONS;
        for (const line of order.lines) {
            const trace = traces.get(String(line.id));
            if (!trace || budget <= 0) continue;
            const step = await this.confirmedStep(ctx, order, line, trace, memo, {
                spend: () => {
                    budget -= 1;
                    return budget >= 0;
                },
                offerable: async ruleId =>
                    (await shownRuleIds(this.connection, ctx, [ruleId], counterparty)).size > 0,
            });
            if (step) next.push(step);
        }
        return next;
    }

    // Every grant that makes up the price, one or several when discounts stack.
    private async allOfferable(
        trace: LineTrace,
        offerable: (ruleId: string) => Promise<boolean>,
    ): Promise<boolean> {
        const applied = trace.candidates.filter(c => c.reason.startsWith('won'));
        for (const c of applied) {
            if (c.kind === 'grant' && !(await offerable(c.ruleId))) return false;
        }
        return true;
    }

    private async confirmedStep(
        ctx: RequestContext,
        order: Order,
        line: OrderLine,
        trace: LineTrace,
        memo: LookupMemo,
        hint: { spend: () => boolean; offerable: (ruleId: string) => Promise<boolean> },
    ): Promise<NextBenefit | null> {
        const variantId = String(line.productVariantId);
        const { weight } = await this.prices.getVariantFacetsAndWeight(ctx, variantId, memo);
        const unitPrice = line.quantity > 0 ? line.linePriceWithTax / line.quantity : 0;
        for (const add of quantitySteps(trace, { weightKg: weight, unitPrice })) {
            if (!hint.spend()) return null;
            const lineId = String(line.id);
            const hinted = { order, quantity: line.quantity + add, lineId };
            const lines = await this.prices.qualifyingLines(ctx, hinted, variantId, memo);
            // Only goods in stock are offered.
            if (lines.find(l => l.lineId === lineId)?.quantity !== hinted.quantity) continue;
            const collector = new PriceTraceCollector();
            const { customerPrice } = await this.prices.resolve(ctx, variantId, hinted, {
                memo,
                trace: collector,
            });
            const after = toLineTrace(collector, customerPrice);
            const percent = after?.percent ?? 0;
            if (after && after.customerPrice < trace.customerPrice && percent > 0) {
                if (!(await this.allOfferable(after, hint.offerable))) continue;
                return { orderLineId: String(line.id), addQuantity: add, percent };
            }
        }
        return null;
    }
}
