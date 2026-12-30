import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';

import { getManyBounded } from 'shared';

import { QUANTITY_BENEFITS } from './discount-benefit';
import { DiscountRule, DiscountRuleOperationKind } from './discount-rule.entity';
import { DiscountGrant } from './discount-grant.entity';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { LookupMemo, memoized } from './lookup-memo';
import { ladderCandidate } from './ladder-trace';
import type { PriceTraceCollector } from './price-trace';

const loggerCtx = 'PromoDiscountRuleService';

// Issue #107 — see DiscountRuleService.upsertPromoRule.
export interface PromoDiscountRuleInput {
    erpId: string;
    percent: number;
    validFrom: Date;
    validTo: Date | null;
    triggerProductErpId: string;
    triggerQuantity: number;
    giftProductErpId: string | null;
    giftQuantity: number | null;
    operationKind: DiscountRuleOperationKind;
}

// Promo rules differ in shape (no priceTypeCode/facetCode); keep them out of DiscountRuleService.
// Never sync into the priceType-scoped registry: DiscountRegistryEntry.priceTypeCode is required.
@Injectable()
export class PromoDiscountRuleService {
    constructor(private connection: TransactionalConnection) {}

    async upsertPromoRule(
        ctx: RequestContext,
        input: PromoDiscountRuleInput,
    ): Promise<DiscountRule> {
        const repo = this.connection.getRepository(ctx, DiscountRule);
        let record = await repo.findOne({ where: { erpId: input.erpId } });
        const values: Partial<DiscountRule> = {
            erpId: input.erpId,
            priceTypeCode: null,
            facetCode: null,
            facetValueCode: null,
            minWeightKg: null,
            minAmount: null,
            percent: input.percent,
            validFrom: input.validFrom,
            validTo: input.validTo,
            triggerProductErpId: input.triggerProductErpId,
            triggerQuantity: input.triggerQuantity,
            giftProductErpId: input.giftProductErpId,
            giftQuantity: input.giftQuantity,
            operationKind: input.operationKind,
        };
        if (record) {
            Object.assign(record, values);
        } else {
            record = repo.create(values);
        }
        return repo.save(record);
    }

    // Withdrawn in the ERP: remove so it stops applying. Only promo rows (operationKind set) are touched.
    async removePromoRule(ctx: RequestContext, erpId: string): Promise<boolean> {
        const repo = this.connection.getRepository(ctx, DiscountRule);
        const rule = await repo
            .createQueryBuilder('dr')
            .where('dr."erpId" = :erpId AND dr."operationKind" IS NOT NULL', { erpId })
            .getOne();
        if (!rule) return false;
        const id = String(rule.id);
        const grants = await this.connection
            .getRepository(ctx, DiscountGrant)
            .countBy({ discountRuleId: id });
        const entries = await this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .countBy({ discountRuleId: id });
        if (grants + entries > 0) {
            throw new Error(
                `Promo rule ${erpId} (id ${id}) is referenced by ${grants} grant(s) and ${entries} registry entr(ies); refusing to delete`,
            );
        }
        await repo.delete({ id: rule.id });
        Logger.verbose(`Deleted withdrawn promo rule erpId=${erpId} id=${id}`, loggerCtx);
        return true;
    }

    // Returns null without order context: promo rules can't be evaluated without the order's lines.
    // No priceTypeCode filter: promo rules apply regardless of the customer's price type.
    async getBestPromoPercent(
        ctx: RequestContext,
        productErpId: string,
        now: Date,
        quantityInOrderByProductErpId: Map<string, number>,
        memo?: LookupMemo,
        trace?: PriceTraceCollector,
    ): Promise<number | null> {
        if (quantityInOrderByProductErpId.size === 0) return null;
        const rules = await memoized(memo, `promo:${productErpId}`, () =>
            getManyBounded(
                this.connection
                    .getRepository(ctx, DiscountRule)
                    .createQueryBuilder('dr')
                    .where(
                        '(dr.triggerProductErpId = :productErpId OR dr.giftProductErpId = :productErpId)',
                        { productErpId },
                    )
                    // NULL validTo (open-ended promo) never matches: such a rule is not applied
                    .andWhere(
                        'dr.validFrom <= :now AND dr.validTo >= :now AND dr.frozenAt IS NULL',
                        { now },
                    )
                    .andWhere('dr.benefitType NOT IN (:...quantityTypes)', {
                        quantityTypes: QUANTITY_BENEFITS,
                    }),
            ),
        );

        const matching = rules.filter(rule => {
            const triggerQty =
                quantityInOrderByProductErpId.get(rule.triggerProductErpId ?? '') ?? 0;
            const need = rule.triggerQuantity ?? 0;
            if (triggerQty < need) {
                trace?.add(
                    ladderCandidate(rule, 'promo', false, 'trigger-quantity-not-reached', {
                        met: false,
                        have: triggerQty,
                        need,
                        metric: 'quantity',
                    }),
                );
                return false;
            }
            // Gift-type discounts productErpId only when it IS the gift; percent-type only when it IS the trigger.
            const applies = rule.giftProductErpId
                ? rule.giftProductErpId === productErpId
                : rule.triggerProductErpId === productErpId;
            if (applies) trace?.add(ladderCandidate(rule, 'promo', true, ''));
            return applies;
        });

        if (matching.length === 0) return null;
        return Math.max(...matching.map(r => r.percent));
    }
}
