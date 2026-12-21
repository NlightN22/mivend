import { Injectable } from '@nestjs/common';
import { CustomerService, Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { Counterparty, CounterpartyService } from '@mivend/plugin-counterparty';
import { BranchSettingsService } from '@mivend/plugin-access-control';
import { CommercialPolicyReadService, decidePercent } from '@mivend/plugin-commercial-policies';

import { PriceEntryService } from './price-entry.service';
import { DiscountRuleService, DiscountTierVM } from './discount-rule.service';
import { PromoDiscountRuleService } from './promo-discount-rule.service';
import { DiscountSetupRulesService } from './discount-setup-rules.service';
import { getProductErpId, buildProductErpQuantities } from './promo-product-lookup';
import { LookupMemo, memoized } from './lookup-memo';
import { BUDGET_ORDER_KEY } from './marketing-budget-exclusion';
import { VariantFacetsAndWeight, loadFacetsAndWeight, preloadOrderLookups } from './order-preload';
import type { PriceTraceCollector } from './price-trace';
import { buildAggregates } from './order-aggregates';
import { QualifyingLine, QualifyingLinesService } from './qualifying-lines';
import { priceWithBenefits } from './price-benefit-resolution';
import './types';

export interface ResolvedPrice {
    customerPrice: number | null;
    compareAtPrice: number | null;
}

export interface CatalogPricingScope {
    userCode: string | null;
    defaultCode: string | null;
    counterparty: Counterparty | null;
}

export interface OrderPricingContext {
    order: Order;
    quantity: number;
    // The order line being priced; `quantity` replaces its quantity.
    lineId?: string;
}

export interface ResolveOptions {
    // false: the order only identifies the customer; tier, promo and counterparty rules are skipped.
    orderRules?: boolean;
    // Shared across the lines of one order so sibling lookups run once per order, not once per line.
    memo?: LookupMemo;
    // Receives every rule considered and why it lost or did not apply (the confirmed order's decision trace).
    trace?: PriceTraceCollector;
}

@Injectable()
export class PriceResolutionService {
    constructor(
        private priceEntryService: PriceEntryService,
        private discountRuleService: DiscountRuleService,
        private connection: TransactionalConnection,
        private customerService: CustomerService,
        private counterpartyService: CounterpartyService,
        private branchSettingsService: BranchSettingsService,
        private promoDiscountRuleService: PromoDiscountRuleService,
        private discountSetupRulesService: DiscountSetupRulesService,
        private commercialPolicies: CommercialPolicyReadService,
        private qualifying: QualifyingLinesService,
    ) {}

    qualifyingLines(
        ctx: RequestContext,
        orderContext: OrderPricingContext,
        variantId: string,
        memo?: LookupMemo,
    ): Promise<QualifyingLine[]> {
        const { order, quantity, lineId } = orderContext;
        return this.qualifying.forOrder(ctx, order, { variantId, quantity, lineId }, memo);
    }

    preload(ctx: RequestContext, order: Order, memo: LookupMemo): Promise<void> {
        return preloadOrderLookups(
            this.connection,
            this.priceEntryService,
            ctx,
            order,
            memo,
            async customerId => {
                const counterparty = await memoized(memo, `cp:${customerId}`, () =>
                    this.counterpartyService.getForCustomer(ctx, customerId),
                );
                return this.branchDefaultCode(ctx, counterparty, memo);
            },
        );
    }

    async resolve(
        ctx: RequestContext,
        variantId: string,
        orderContext?: OrderPricingContext,
        options?: ResolveOptions,
    ): Promise<ResolvedPrice> {
        const ruleContext = options?.orderRules === false ? undefined : orderContext;
        // The order's customer sets the price type: an admin-created order has an admin as activeUserId.
        const memo = options?.memo;
        if (orderContext) memo?.set(BUDGET_ORDER_KEY, orderContext.order);
        const priceTypeCode = orderContext?.order.customerId
            ? await memoized(memo, `ptc:${String(orderContext.order.customerId)}`, () =>
                  this.priceEntryService.getPriceTypeCodeForCustomer(
                      ctx,
                      String(orderContext.order.customerId),
                  ),
              )
            : await this.userPriceTypeCode(ctx, memo);

        // Customer-scoped grants discount only their granted counterparties.
        const counterparty = await this.resolveCounterparty(ctx, orderContext, memo);
        const counterpartyId = counterparty ? String(counterparty.id) : null;

        let basePrice: number | null = null;
        let effectivePriceTypeCode: string | null = null;
        let effectiveCounterpartyId: string | null = null;
        if (priceTypeCode) {
            basePrice = await this.forVariant(ctx, variantId, priceTypeCode, memo);
            if (basePrice !== null) {
                effectivePriceTypeCode = priceTypeCode;
                effectiveCounterpartyId = counterpartyId;
            }
        }

        // Fallback must be the branch default price type, never a raw search-index price or zero.
        // Only general discounts apply here, so effectiveCounterpartyId stays null.
        if (effectivePriceTypeCode === null) {
            const defaultPriceTypeCode = await this.branchDefaultCode(ctx, counterparty, memo);
            if (defaultPriceTypeCode) {
                basePrice = await this.forVariant(ctx, variantId, defaultPriceTypeCode, memo);
                effectivePriceTypeCode = basePrice !== null ? defaultPriceTypeCode : null;
            }
        }

        if (basePrice === null || effectivePriceTypeCode === null) {
            return { customerPrice: null, compareAtPrice: null };
        }
        const priceTypeCodeForDiscount = effectivePriceTypeCode;

        const { facetValues, productId } = await this.getVariantFacetsAndWeight(
            ctx,
            variantId,
            memo,
        );
        const lines = ruleContext
            ? await this.qualifyingLines(ctx, ruleContext, variantId, memo)
            : null;
        const { weightByFacet, amountByFacet } = lines
            ? await buildAggregates(this, ctx, priceTypeCodeForDiscount, lines, memo)
            : {
                  weightByFacet: new Map<string, number>(),
                  amountByFacet: new Map<string, number>(),
              };

        const percent = await this.discountRuleService.getBestPercent(
            ctx,
            priceTypeCodeForDiscount,
            facetValues,
            new Date(),
            weightByFacet,
            amountByFacet,
            effectiveCounterpartyId,
            memo,
            options?.trace,
        );
        if (options?.trace)
            options.trace.base = { priceTypeCode: priceTypeCodeForDiscount, basePrice };

        // Promo and counterparty rules need the line quantities of a real order.
        const productErpQuantities = lines
            ? await buildProductErpQuantities(this.connection, ctx, lines, memo)
            : null;
        const productErpId = await getProductErpId(this.connection, ctx, variantId, memo);
        const promoPercent = ruleContext
            ? await this.promoDiscountRuleService.getBestPromoPercent(
                  ctx,
                  productErpId,
                  new Date(),
                  productErpQuantities!,
                  memo,
                  options?.trace,
              )
            : null;
        // Without an order only threshold-0 rules with an empty contract match (docs/pricing.md).
        const counterpartyRulePercent = await this.discountSetupRulesService.getBestPercent(
            ctx,
            orderContext?.order,
            counterparty,
            priceTypeCodeForDiscount,
            productErpId,
            productErpQuantities ?? new Map<string, number>(),
            (lines ?? []).reduce((sum, l) => sum + l.amount, 0),
            new Date(),
            memo,
            options?.trace,
        );

        const rules = await this.commercialPolicies.priceRules(
            ctx,
            { counterpartyId, facetValues },
            memo,
        );
        if (options?.trace) options.trace.rules = rules;
        const decision = decidePercent(
            {
                operative: percent,
                marketing: promoPercent,
                'special-terms': counterpartyRulePercent,
            },
            rules,
        );
        // A named term is the counterparty's own, so it also reaches a customer priced by the branch default.
        return priceWithBenefits(
            ctx,
            this.discountRuleService,
            code => this.forVariant(ctx, variantId, code, memo),
            {
                basePrice,
                decision,
                rules,
                priceTypeCode: priceTypeCodeForDiscount,
                productId,
                facetValues,
                counterpartyId,
                quantity: productErpQuantities
                    ? {
                          productErpId,
                          lineQuantity: orderContext!.quantity,
                          quantities: productErpQuantities,
                      }
                    : undefined,
            },
            memo,
            options?.trace,
        );
    }

    // The order's customer wins over the caller; the whole Counterparty also carries branchId.
    private async resolveCounterparty(
        ctx: RequestContext,
        orderContext?: OrderPricingContext,
        memo?: LookupMemo,
    ): Promise<Counterparty | null> {
        let customerId: string | undefined;
        if (orderContext?.order.customerId) {
            customerId = String(orderContext.order.customerId);
        } else if (ctx.activeUserId) {
            const userId = ctx.activeUserId;
            customerId = await memoized(memo, `custu:${String(userId)}`, async () => {
                const customer = await this.customerService.findOneByUserId(ctx, userId);
                return customer ? String(customer.id) : undefined;
            });
        }
        if (!customerId) return null;
        const id = customerId;
        return memoized(memo, `cp:${id}`, () => this.counterpartyService.getForCustomer(ctx, id));
    }

    forVariant(
        ctx: RequestContext,
        variantId: string,
        priceTypeCode: string,
        memo?: LookupMemo,
    ): Promise<number | null> {
        return memoized(memo, `price:${variantId}:${priceTypeCode}`, () =>
            this.priceEntryService.getForVariant(ctx, variantId, priceTypeCode),
        );
    }

    getVariantFacetsAndWeight(
        ctx: RequestContext,
        variantId: string,
        memo?: LookupMemo,
    ): Promise<VariantFacetsAndWeight> {
        return memoized(memo, `fw:${variantId}`, () =>
            loadFacetsAndWeight(this.connection, ctx, variantId),
        );
    }

    // No order context here: rungs are informational and must not imply a price not yet earned.
    async resolveTiers(
        ctx: RequestContext,
        variantId: string,
        memo?: LookupMemo,
    ): Promise<DiscountTierVM[]> {
        const priceTypeCode = await this.userPriceTypeCode(ctx, memo);
        if (!priceTypeCode) return [];
        // No PriceEntry for this variant+priceType means there is no base price to ever
        // discount from — showing a tier ladder badge would be pure noise/misleading.
        const basePrice = await this.forVariant(ctx, variantId, priceTypeCode, memo);
        if (basePrice === null) return [];
        const { facetValues } = await this.getVariantFacetsAndWeight(ctx, variantId, memo);
        return this.discountRuleService.getTiers(
            ctx,
            priceTypeCode,
            facetValues,
            new Date(),
            await this.counterpartyId(ctx, undefined, memo),
            memo,
        );
    }

    async counterpartyId(
        ctx: RequestContext,
        orderContext?: OrderPricingContext,
        memo?: LookupMemo,
    ): Promise<string | null> {
        const counterparty = await this.resolveCounterparty(ctx, orderContext, memo);
        return counterparty ? String(counterparty.id) : null;
    }

    // The viewer's price type, branch-default fallback and counterparty: what a catalog preload needs to know up front.
    async catalogPricingScope(ctx: RequestContext, memo: LookupMemo): Promise<CatalogPricingScope> {
        const counterparty = await this.resolveCounterparty(ctx, undefined, memo);
        return {
            userCode: await this.userPriceTypeCode(ctx, memo),
            defaultCode: await this.branchDefaultCode(ctx, counterparty, memo),
            counterparty,
        };
    }

    private userPriceTypeCode(ctx: RequestContext, memo?: LookupMemo): Promise<string | null> {
        return memoized(memo, 'ptu', () => this.priceEntryService.getPriceTypeCodeForUser(ctx));
    }

    private async branchDefaultCode(
        ctx: RequestContext,
        counterparty: Counterparty | null,
        memo?: LookupMemo,
    ): Promise<string | null> {
        const branchId = counterparty?.branchId ?? undefined;
        const branchSettings = await memoized(memo, `bs:${String(branchId)}`, () =>
            this.branchSettingsService.resolveEffective(ctx, branchId),
        );
        if (!branchSettings) return null;
        const priceTypeId = branchSettings.defaultPriceTypeId;
        return memoized(memo, `ptid:${priceTypeId}`, () =>
            this.priceEntryService.getPriceTypeCodeById(ctx, priceTypeId),
        );
    }
}
