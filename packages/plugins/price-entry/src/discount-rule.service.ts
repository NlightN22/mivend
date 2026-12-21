import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { In } from 'typeorm';
import { getPageAndCount, readAllByKeysetWarned } from 'shared';

import { DEFAULT_LIST_TAKE, type ReadLimits } from './read-batches';
import { LookupMemo, memoized } from './lookup-memo';
import { isPriceBenefit, isQuantityBenefit, PRICE_BENEFITS } from './discount-benefit';
import { concernsLine, quantityMiss, type QuantityContext } from './quantity-benefits';
import { DiscountRule } from './discount-rule.entity';
import type { DiscountRuleInput, DiscountTierVM, VariantFacetValue } from './discount-rule.types';
import { DiscountRegistryService } from './discount-registry.service';
import { DocumentScopePort } from './document-scope.port';
import { filterByGrantScope, traceUnmetRungs } from './grant-scope-filter';
import { isPortalOrigin } from './ladder-rules';
import { ladderCandidate, thresholdProgress } from './ladder-trace';
import type { PriceTraceCollector } from './price-trace';
import { publishedRungs } from './rule-publication';

const loggerCtx = 'DiscountRulePlugin';

// Promo rules have no priceTypeCode and the registry column is required, so they are skipped.
function isPromoRuleOrigin(rule: Pick<DiscountRule, 'triggerProductErpId'>): boolean {
    return rule.triggerProductErpId != null;
}

export type { DiscountRuleInput, DiscountTierVM, VariantFacetValue };

@Injectable()
export class DiscountRuleService {
    constructor(
        private connection: TransactionalConnection,
        private discountRegistryService: DiscountRegistryService,
        private documentScopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    async upsert(ctx: RequestContext, input: DiscountRuleInput): Promise<DiscountRule> {
        const repo = this.connection.getRepository(ctx, DiscountRule);
        let record = await repo.findOne({ where: { erpId: input.erpId } });
        if (record) {
            Object.assign(record, input);
        } else {
            record = repo.create(input);
        }
        const saved = await repo.save(record);
        if (!isPortalOrigin(saved.erpId) && !isPromoRuleOrigin(saved)) {
            // DiscountRuleInput never sets validTo; this branch only sees facet/priceType-threshold rules,
            // so priceTypeCode and validTo are non-null despite the nullable entity columns.
            await this.discountRegistryService.upsertFromRule(ctx, {
                ...saved,
                priceTypeCode: saved.priceTypeCode as string,
                validTo: saved.validTo as Date,
            });
        }
        return saved;
    }

    // Promo rules (triggerProductErpId set) are excluded: they have no priceTypeCode to list under.
    async findByPriceType(
        ctx: RequestContext,
        priceTypeCode?: string,
        take = DEFAULT_LIST_TAKE,
        allowedCodes?: string[],
        skip = 0,
    ): Promise<{ items: DiscountRule[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, DiscountRule)
            .createQueryBuilder('dr')
            .where('dr.triggerProductErpId IS NULL');
        if (priceTypeCode) qb.andWhere('dr.priceTypeCode = :priceTypeCode', { priceTypeCode });
        if (allowedCodes)
            qb.andWhere('dr.priceTypeCode IN (:...allowedCodes)', {
                allowedCodes: allowedCodes.length ? allowedCodes : [''],
            });
        qb.orderBy('dr.validTo', 'DESC').addOrderBy('dr.id', 'ASC');
        return getPageAndCount(qb, take, skip);
    }

    async bulkUpsert(ctx: RequestContext, entries: DiscountRuleInput[]): Promise<number> {
        if (entries.length === 0) return 0;
        const repo = this.connection.getRepository(ctx, DiscountRule);
        await repo
            .createQueryBuilder()
            .insert()
            .into(DiscountRule)
            .values(entries)
            .orUpdate(
                [
                    'priceTypeCode',
                    'facetCode',
                    'facetValueCode',
                    'percent',
                    'validFrom',
                    'validTo',
                    'minWeightKg',
                    'minAmount',
                ],
                ['erpId'],
            )
            .execute();

        // INSERT ... ON CONFLICT does not return affected rows portably via the query builder, so re-fetch
        // by erpId to sync the registry; the extra query is cheap at bulk-upsert batch sizes.
        const nonPortalErpIds = entries.map(e => e.erpId).filter(erpId => !isPortalOrigin(erpId));
        if (nonPortalErpIds.length > 0) {
            const saved = await repo.find({ where: { erpId: In(nonPortalErpIds) } });
            for (const rule of saved) {
                // bulkUpsert only writes facet/priceType-threshold rows, so validTo is non-null, as in upsert().
                await this.discountRegistryService.upsertFromRule(ctx, {
                    ...rule,
                    validTo: rule.validTo as Date,
                });
            }
        }

        Logger.verbose(`Bulk upserted ${entries.length} discount rules`, loggerCtx);
        return entries.length;
    }

    private activeRules(
        ctx: RequestContext,
        priceTypeCode: string,
        now: Date,
        memo?: LookupMemo,
        limits: ReadLimits = {},
    ): Promise<DiscountRule[]> {
        return memoized(memo, `dr:${priceTypeCode}`, () =>
            readAllByKeysetWarned<DiscountRule>(
                (afterId, take) =>
                    this.connection
                        .getRepository(ctx, DiscountRule)
                        .createQueryBuilder('dr')
                        // Price benefits name their own price list, so they are read for every price type.
                        .where(
                            '(dr.priceTypeCode = :priceTypeCode OR dr.benefitType IN (:...priced))',
                            { priceTypeCode, priced: PRICE_BENEFITS },
                        )
                        .andWhere('dr.validFrom <= :now AND dr.validTo >= :now', { now })
                        .andWhere('dr.id > :lastId', { lastId: afterId ?? 0 })
                        .orderBy('dr.id', 'ASC')
                        .take(take)
                        .getMany(),
                loggerCtx,
                limits.batchSize,
                limits.ceiling,
            ),
        );
    }

    // Threshold rules qualify only once the order's aggregate reaches minWeightKg/minAmount;
    // catalog display passes empty maps (quantity unknown), and a rule never sets both metrics.
    async getBestPercent(
        ctx: RequestContext,
        priceTypeCode: string,
        variantFacetValues: VariantFacetValue[],
        now: Date,
        weightByFacet: Map<string, number> = new Map(),
        amountByFacet: Map<string, number> = new Map(),
        counterpartyId: string | null = null,
        memo?: LookupMemo,
        trace?: PriceTraceCollector,
    ): Promise<number | null> {
        const rules = await this.activeRules(ctx, priceTypeCode, now, memo);

        const unmet: DiscountRule[] = [];
        const matching = rules.filter(rule => {
            if (isPriceBenefit(rule)) return false;
            const facetMatches =
                (rule.facetCode === null && rule.facetValueCode === null) ||
                variantFacetValues.some(
                    fv => fv.facetCode === rule.facetCode && fv.valueCode === rule.facetValueCode,
                );
            if (!facetMatches) return false;
            const { met } = thresholdProgress(rule, weightByFacet, amountByFacet);
            if (!met) unmet.push(rule);
            return met;
        });
        if (trace) {
            await traceUnmetRungs(
                this.connection,
                this.documentScopes,
                ctx,
                unmet,
                counterpartyId,
                trace,
                {
                    weightByFacet,
                    amountByFacet,
                    memo,
                },
            );
        }

        if (matching.length === 0) return null;
        const scoped = await filterByGrantScope(
            this.connection,
            this.documentScopes,
            ctx,
            matching,
            counterpartyId,
            memo,
            trace,
        );
        if (scoped.length === 0) return null;
        return Math.max(...scoped.map(r => r.percent));
    }

    async getPriceBenefits(
        ctx: RequestContext,
        priceTypeCode: string,
        productId: string,
        variantFacetValues: VariantFacetValue[],
        now: Date,
        counterpartyId: string | null,
        memo?: LookupMemo,
        trace?: PriceTraceCollector,
        quantity?: QuantityContext,
    ): Promise<DiscountRule[]> {
        const rules = await this.activeRules(ctx, priceTypeCode, now, memo);
        const covering = rules.filter(rule => {
            if (!isPriceBenefit(rule)) return false;
            if (isQuantityBenefit(rule)) {
                if (!quantity || !concernsLine(rule, quantity)) return false;
                const miss = quantityMiss(rule, rules, quantity);
                if (miss) {
                    trace?.add(
                        ladderCandidate(rule, 'grant', false, 'trigger-quantity-not-reached', {
                            met: false,
                            ...miss,
                            metric: 'quantity',
                        }),
                    );
                }
                return !miss;
            }
            if (rule.productIds?.length) return rule.productIds.includes(productId);
            return (
                rule.facetCode === null ||
                variantFacetValues.some(
                    fv => fv.facetCode === rule.facetCode && fv.valueCode === rule.facetValueCode,
                )
            );
        });
        // The caller traces these with their price; only the refused ones are traced here.
        return filterByGrantScope(
            this.connection,
            this.documentScopes,
            ctx,
            covering,
            counterpartyId,
            memo,
            trace,
            true,
        );
    }

    async getTiers(
        ctx: RequestContext,
        priceTypeCode: string,
        variantFacetValues: VariantFacetValue[],
        now: Date,
        counterpartyId: string | null,
        memo?: LookupMemo,
    ): Promise<DiscountTierVM[]> {
        const rules = await this.activeRules(ctx, priceTypeCode, now, memo);
        // Scoped over the whole price type, not per variant, so a catalog page reads the grants once.
        const own = await filterByGrantScope(
            this.connection,
            this.documentScopes,
            ctx,
            rules.filter(rule => rule.minWeightKg !== null || rule.minAmount !== null),
            counterpartyId,
            memo,
        );

        const visible = await publishedRungs(this.connection, ctx, own, counterpartyId, memo);
        const matching = visible.filter(rule => {
            if (isPriceBenefit(rule)) return false;
            const facetMatches = variantFacetValues.some(
                fv => fv.facetCode === rule.facetCode && fv.valueCode === rule.facetValueCode,
            );
            return facetMatches;
        });

        return matching
            .map(r => ({
                percent: r.percent,
                minWeightKg: r.minWeightKg,
                minAmount: r.minAmount,
                facetCode: r.facetCode as string,
                facetValueCode: r.facetValueCode as string,
            }))
            .sort(
                (a, b) => (a.minWeightKg ?? a.minAmount ?? 0) - (b.minWeightKg ?? b.minAmount ?? 0),
            );
    }
}
