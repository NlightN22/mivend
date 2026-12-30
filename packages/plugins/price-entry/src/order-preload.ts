import {
    Order,
    ProductVariant,
    RequestContext,
    TransactionalConnection,
    translateEntity,
} from '@vendure/core';
import { getManyBounded } from 'shared';
import { In } from 'typeorm';

import { QUANTITY_BENEFITS } from './discount-benefit';
import { DiscountRule } from './discount-rule.entity';
import { pieceWeightKg } from './piece-weight';
import { VariantFacetValue } from './discount-rule.service';
import { LookupMemo, memoized } from './lookup-memo';
import { PriceEntryService } from './price-entry.service';

interface VariantFacetValueWithName extends VariantFacetValue {
    name: string;
}

export interface VariantFacetsAndWeight {
    facetValues: VariantFacetValueWithName[];
    weight: number;
    productId: string;
}

// Facet values are assigned at the Product level, not the variant, so both levels are loaded.
export const VARIANT_FACET_RELATIONS = [
    'facetValues',
    'facetValues.facet',
    'facetValues.translations',
    'product',
    'product.facetValues',
    'product.facetValues.facet',
    'product.facetValues.translations',
    'product.customFields.manufacturer',
];

export const MANUFACTURER_FACET_CODE = 'manufacturer';

export function toFacetsAndWeight(
    ctx: RequestContext,
    variant: ProductVariant,
): VariantFacetsAndWeight {
    const all = [...variant.facetValues, ...(variant.product?.facetValues ?? [])];
    const facetValues: VariantFacetValueWithName[] = all.map(fv => ({
        facetCode: fv.facet.code,
        valueCode: fv.code,
        name: translateEntity(fv, ctx.languageCode).name,
    }));
    // The brand is a product relation, not a facet; a synthetic entry lets "manufacturer" rules match by ERP id.
    // Typed locally: the field's declaration lives in erp-integration and a second one would conflict.
    const manufacturer = (
        variant.product?.customFields as {
            manufacturer?: { externalId: string; name: string | null } | null;
        }
    )?.manufacturer;
    if (manufacturer?.externalId) {
        facetValues.push({
            facetCode: MANUFACTURER_FACET_CODE,
            valueCode: manufacturer.externalId,
            name: manufacturer.name ?? '',
        });
    }
    return {
        facetValues,
        weight: pieceWeightKg(variant.customFields),
        productId: String(variant.product?.id ?? variant.productId),
    };
}

export async function loadFacetsAndWeight(
    connection: TransactionalConnection,
    ctx: RequestContext,
    variantId: string,
): Promise<VariantFacetsAndWeight> {
    const variant = await connection.getRepository(ctx, ProductVariant).findOne({
        where: { id: variantId },
        relations: VARIANT_FACET_RELATIONS,
    });
    return variant
        ? toFacetsAndWeight(ctx, variant)
        : { facetValues: [], weight: 0, productId: '' };
}

// One query seeds the facet/weight and ERP id lookups of every variant in the list; returns the ERP id per found variant.
export async function preloadVariantFacets(
    connection: TransactionalConnection,
    ctx: RequestContext,
    variantIds: string[],
    memo: LookupMemo,
): Promise<Map<string, string>> {
    const variants = await connection.getRepository(ctx, ProductVariant).find({
        where: { id: In(variantIds) },
        relations: VARIANT_FACET_RELATIONS,
    });
    const erpIdByVariant = new Map<string, string>();
    for (const variant of variants) {
        const id = String(variant.id);
        const erpId = variant.product?.customFields?.externalId ?? '';
        memo.set(`fw:${id}`, toFacetsAndWeight(ctx, variant));
        memo.set(`erp:${id}`, erpId);
        erpIdByVariant.set(id, erpId);
    }
    return erpIdByVariant;
}

// Seeds the memo with one query per kind for the whole order, so the per-line pass finds every lookup cached.
export async function preloadOrderLookups(
    connection: TransactionalConnection,
    priceEntryService: PriceEntryService,
    ctx: RequestContext,
    order: Order,
    memo: LookupMemo,
    resolveDefaultCode: (customerId: string) => Promise<string | null>,
): Promise<void> {
    const variantIds = [...new Set(order.lines.map(l => String(l.productVariantId)))];
    if (variantIds.length === 0) return;

    const erpIdByVariant = await preloadVariantFacets(connection, ctx, variantIds, memo);
    const erpIds = new Set([...erpIdByVariant.values()].filter(Boolean));

    if (erpIds.size > 0) {
        const now = new Date();
        const rules = await getManyBounded(
            connection
                .getRepository(ctx, DiscountRule)
                .createQueryBuilder('dr')
                .where(
                    '(dr.triggerProductErpId IN (:...erpIds) OR dr.giftProductErpId IN (:...erpIds))',
                    {
                        erpIds: [...erpIds],
                    },
                )
                // NULL validTo (open-ended promo) never matches: such a rule is not applied
                .andWhere('dr.validFrom <= :now AND dr.validTo >= :now AND dr.frozenAt IS NULL', {
                    now,
                })
                .andWhere('dr.benefitType NOT IN (:...quantityTypes)', {
                    quantityTypes: QUANTITY_BENEFITS,
                }),
        );
        for (const erpId of erpIds) {
            memo.set(
                `promo:${erpId}`,
                rules.filter(r => r.triggerProductErpId === erpId || r.giftProductErpId === erpId),
            );
        }
    }

    if (order.customerId) {
        const customerId = String(order.customerId);
        const code = await memoized(memo, `ptc:${customerId}`, () =>
            priceEntryService.getPriceTypeCodeForCustomer(ctx, customerId),
        );
        let missing = variantIds;
        if (code) {
            const prices = await priceEntryService.getForVariants(ctx, variantIds, code);
            for (const id of variantIds) memo.set(`price:${id}:${code}`, prices.get(id) ?? null);
            missing = variantIds.filter(id => prices.get(id) == null);
        }
        const defaultCode = missing.length > 0 ? await resolveDefaultCode(customerId) : null;
        if (defaultCode && defaultCode !== code) {
            const prices = await priceEntryService.getForVariants(ctx, missing, defaultCode);
            for (const id of missing)
                memo.set(`price:${id}:${defaultCode}`, prices.get(id) ?? null);
        }
    }
}
