import { hasSecuredQuantity } from './qualifying-lines';
import { Args, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import {
    ActiveOrderService,
    Allow,
    Ctx,
    ForbiddenError,
    Order,
    PaginatedList,
    RequestContext,
    Transaction,
    TransactionalConnection,
} from '@vendure/core';
import { PriceTypeAccessService } from '@mivend/plugin-access-control';

import { PriceEntryInput, PriceEntryService, PriceEntryView } from './price-entry.service';
import { pageArgs, type ListOptions } from './read-batches';
import { DiscountRule } from './discount-rule.entity';
import { DiscountRuleInput, DiscountRuleService, DiscountTierVM } from './discount-rule.service';
import { OrderLineContextService } from './order-line-context.service';
import { CatalogPricingService } from './catalog-pricing.service';
import { PriceResolutionService } from './price-resolution.service';
import { TierProgressService, TierProgressVM } from './tier-progress.service';

@Resolver('ProductVariant')
export class ProductVariantPriceResolver {
    private activeOrders = new WeakMap<RequestContext, Promise<Order>>();

    constructor(
        private activeOrderService: ActiveOrderService,
        private connection: TransactionalConnection,
        private tierProgressService: TierProgressService,
        private catalogPricing: CatalogPricingService,
    ) {}

    // One order load per request, shared by every variant resolved in a catalog list.
    private activeOrderFor(ctx: RequestContext): Promise<Order> {
        let order = this.activeOrders.get(ctx);
        if (!order) {
            order = this.loadActiveOrder(ctx);
            this.activeOrders.set(ctx, order);
        }
        return order;
    }

    private async loadActiveOrder(ctx: RequestContext): Promise<Order> {
        const active = await this.activeOrderService.getActiveOrder(ctx, undefined);
        const order = active
            ? await this.connection
                  .getRepository(ctx, Order)
                  .findOne({ where: { id: active.id }, relations: ['lines'] })
            : null;
        return order ?? new Order({ lines: [] });
    }

    // Catalog view of the active order's progress; an empty or missing cart yields 0 of N.
    // Only the first unreached rung is considered, so a weaker next rung hides a stronger later one.
    @ResolveField()
    async tierProgress(
        @Ctx() ctx: RequestContext,
        @Parent() variant: { id: string },
    ): Promise<TierProgressVM | null> {
        if (!ctx.activeUserId) return null;
        const order = await this.activeOrderFor(ctx);
        const line = order.lines.find(l => String(l.productVariantId) === String(variant.id));
        return this.tierProgressService.resolveTierProgress(
            ctx,
            String(variant.id),
            { order, quantity: line?.quantity ?? 0, lineId: line && String(line.id) },
            await this.catalogPricing.memoAfterBatch(ctx, variant.id),
        );
    }

    @ResolveField()
    async customerPrice(
        @Ctx() ctx: RequestContext,
        @Parent() variant: { id: string },
    ): Promise<number | null> {
        return (await this.catalogPricing.get(ctx, variant.id)).price.customerPrice;
    }

    @ResolveField()
    async compareAtPrice(
        @Ctx() ctx: RequestContext,
        @Parent() variant: { id: string },
    ): Promise<number | null> {
        return (await this.catalogPricing.get(ctx, variant.id)).price.compareAtPrice;
    }

    @ResolveField()
    async discountTiers(
        @Ctx() ctx: RequestContext,
        @Parent() variant: { id: string },
    ): Promise<DiscountTierVM[]> {
        return (await this.catalogPricing.get(ctx, variant.id)).tiers;
    }
}

@Resolver('OrderLine')
export class OrderLineDiscountResolver {
    constructor(
        private priceResolutionService: PriceResolutionService,
        private lineContext: OrderLineContextService,
        private tierProgressService: TierProgressService,
    ) {}

    // Display only: unitPrice already has the discount applied; do not re-derive it here.
    @ResolveField()
    async compareAtPrice(
        @Ctx() ctx: RequestContext,
        @Parent() orderLine: { id: string },
    ): Promise<number | null> {
        const line = await this.lineContext.get(ctx, orderLine.id);
        if (!line) return null;
        const { compareAtPrice } = await this.priceResolutionService.resolve(
            ctx,
            line.productVariantId,
            { order: line.order, quantity: line.quantity, lineId: String(orderLine.id) },
            { memo: this.lineContext.memoFor(ctx) },
        );
        return compareAtPrice;
    }

    // The part of the line that counts towards thresholds; the rest of the ordered quantity is not in stock.
    @ResolveField()
    async securedQuantity(
        @Ctx() ctx: RequestContext,
        @Parent() orderLine: { id: string },
    ): Promise<number | null> {
        const line = await this.lineContext.get(ctx, orderLine.id);
        if (!line || !hasSecuredQuantity(line.order)) return null;
        const lines = await this.priceResolutionService.qualifyingLines(
            ctx,
            { order: line.order, quantity: line.quantity, lineId: String(orderLine.id) },
            line.productVariantId,
            this.lineContext.memoFor(ctx),
        );
        return lines.find(l => l.lineId === String(orderLine.id))?.quantity ?? null;
    }

    // Progress toward the next unreached weight/amount tier for this line's facet —
    // for cart display only, so the customer knows how much more unlocks a better rung.
    @ResolveField()
    async tierProgress(
        @Ctx() ctx: RequestContext,
        @Parent() orderLine: { id: string },
    ): Promise<TierProgressVM | null> {
        const line = await this.lineContext.get(ctx, orderLine.id);
        if (!line) return null;
        return this.tierProgressService.resolveTierProgress(
            ctx,
            line.productVariantId,
            { order: line.order, quantity: line.quantity, lineId: String(orderLine.id) },
            this.lineContext.memoFor(ctx),
        );
    }
}

@Resolver()
export class PriceEntryAdminResolver {
    constructor(
        private priceEntryService: PriceEntryService,
        private priceTypeAccess: PriceTypeAccessService,
    ) {}

    @Query()
    @Allow(Permission.ReadCatalog)
    async priceTypeCodes(@Ctx() ctx: RequestContext): Promise<string[]> {
        return this.priceTypeAccess.allowedCodes(ctx);
    }

    @Query()
    @Allow(Permission.ReadCatalog)
    async priceEntriesForVariants(
        @Ctx() ctx: RequestContext,
        @Args() args: { variantIds: string[]; priceTypeCode: string },
    ): Promise<{ variantId: string; price: number }[]> {
        await this.priceTypeAccess.assertCodeAllowed(ctx, args.priceTypeCode);
        const map = await this.priceEntryService.getForVariants(
            ctx,
            args.variantIds,
            args.priceTypeCode,
        );
        return [...map.entries()].map(([variantId, price]) => ({ variantId, price }));
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCatalog)
    async upsertPriceEntry(
        @Ctx() ctx: RequestContext,
        @Args() args: { variantId: string; priceTypeCode: string; price: number },
    ): Promise<PriceEntryView> {
        await this.priceTypeAccess.assertCodeAllowed(ctx, args.priceTypeCode);
        return this.priceEntryService.upsert(ctx, args.variantId, args.priceTypeCode, args.price);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCatalog)
    async bulkUpsertPriceEntries(
        @Ctx() ctx: RequestContext,
        @Args() args: { entries: PriceEntryInput[] },
    ): Promise<number> {
        const allowed = new Set(await this.priceTypeAccess.allowedCodes(ctx));
        if (args.entries.some(e => !allowed.has(e.priceTypeCode))) throw new ForbiddenError();
        return this.priceEntryService.bulkUpsert(ctx, args.entries);
    }
}

@Resolver()
export class DiscountRuleAdminResolver {
    constructor(
        private discountRuleService: DiscountRuleService,
        private priceTypeAccess: PriceTypeAccessService,
    ) {}

    // ReadCatalog, not UpdateCatalog: anyone who can see a customer's price type can see its discounts.
    @Query()
    @Allow(Permission.ReadCatalog)
    async discountRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { priceTypeCode?: string; options?: ListOptions },
    ): Promise<PaginatedList<DiscountRule>> {
        const { take, skip } = pageArgs(args.options);
        if (args.priceTypeCode) {
            await this.priceTypeAccess.assertCodeAllowed(ctx, args.priceTypeCode);
            return this.discountRuleService.findByPriceType(
                ctx,
                args.priceTypeCode,
                take,
                undefined,
                skip,
            );
        }
        const allowed = await this.priceTypeAccess.allowedCodes(ctx);
        return this.discountRuleService.findByPriceType(ctx, undefined, take, allowed, skip);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCatalog)
    async upsertDiscountRule(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: DiscountRuleInput },
    ): Promise<DiscountRule> {
        await this.priceTypeAccess.assertCodeAllowed(ctx, args.input.priceTypeCode);
        return this.discountRuleService.upsert(ctx, args.input);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCatalog)
    async bulkUpsertDiscountRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { entries: DiscountRuleInput[] },
    ): Promise<number> {
        const allowed = new Set(await this.priceTypeAccess.allowedCodes(ctx));
        if (args.entries.some(e => !allowed.has(e.priceTypeCode))) throw new ForbiddenError();
        return this.discountRuleService.bulkUpsert(ctx, args.entries);
    }
}
