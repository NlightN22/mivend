import { UserInputError, type RequestContext } from '@vendure/core';
import type { LadderScale } from '@mivend/plugin-rebate';

import type { ActivityMechanic, MarketingActivityKind } from './marketing-activity.entity';
import type { DiscountGrantInput } from './discount-grant.types';
import type {
    CreateMarketingActivityInput,
    MarketingMechanicInput,
} from './marketing-activity.types';
import { validateMechanic } from './marketing-activity-validate';
import { mechanicsOf } from './marketing-mechanics';
import { validateQuantityMechanic } from './quantity-mechanic';

export const MAX_EXTRA_MECHANICS = 4;

export interface ResolvedMechanic {
    kind: MarketingActivityKind;
    percent: number;
    ladder: LadderScale | null;
    fixed: boolean;
    quantityKind: 'gift' | 'bundle' | undefined;
    hasProducts: boolean;
    mechanics: ActivityMechanic[];
}

// Exactly one mechanic of the six; the same rule for an activity's first mechanic and each extra one.
export function resolveMechanic(input: MarketingMechanicInput): ResolvedMechanic {
    const fixed = input.fixedPrice != null;
    if (fixed && (input.percent != null || input.ladder || input.gift || input.bundle)) {
        throw new UserInputError(
            'Give exactly one of percent, steps, gift, bundle and fixed price',
        );
    }
    const quantity = validateQuantityMechanic(input);
    const { percent, ladder } =
        quantity || fixed
            ? { percent: quantity?.percent ?? 0, ladder: null }
            : validateMechanic(input.percent, input.ladder);
    const hasProducts = fixed && !!input.productIds?.length;
    if (!quantity && !hasProducts && !(input.facetCode && input.facetValueCode)) {
        throw new UserInputError('A product group is required');
    }
    return {
        kind: fixed ? 'fixed-price' : (quantity?.kind ?? (ladder ? 'ladder' : 'discount')),
        percent,
        ladder,
        fixed,
        quantityKind: quantity?.kind,
        hasProducts,
        mechanics: mechanicsOf(input.gift, input.bundle, ladder),
    };
}

export function benefitTypeFor(input: MarketingMechanicInput): string | null {
    if (input.gift) return 'gift';
    if (input.bundle) return 'bundle';
    if (input.ladder) return 'ladder';
    return input.fixedPrice != null ? 'fixed-price' : null;
}

export function grantInputOf(
    ctx: RequestContext,
    activity: CreateMarketingActivityInput & { template?: DiscountGrantInput['template'] },
    mechanic: MarketingMechanicInput,
    resolved: ResolvedMechanic,
    title: string,
): DiscountGrantInput {
    const hasProducts = resolved.fixed && !!mechanic.productIds?.length;
    return {
        priceTypeCode: activity.priceTypeCode,
        priceTypeCodes: activity.priceTypeCodes ?? null,
        facetCode: mechanic.facetCode,
        facetValueCode: mechanic.facetValueCode,
        percent: resolved.percent,
        ladder: resolved.ladder,
        gift: mechanic.gift ?? null,
        bundle: mechanic.bundle ?? null,
        benefitType: resolved.fixed ? 'fixed-price' : resolved.quantityKind,
        ...(resolved.fixed && {
            fixedPrice: mechanic.fixedPrice,
            currencyCode: ctx.channel.defaultCurrencyCode,
            productIds: hasProducts ? mechanic.productIds!.map(String) : null,
        }),
        validFrom: activity.periodFrom,
        validTo: activity.periodTo,
        justification: activity.justification,
        title,
        partnerId: activity.partnerId ? String(activity.partnerId) : null,
        template: activity.template,
        contractCommitmentId: activity.contractCommitmentId
            ? String(activity.contractCommitmentId)
            : null,
        commitmentExceptionReason: activity.commitmentExceptionReason ?? null,
        fundingOwnPercent: activity.fundingOwnPercent ?? null,
        fundingSupplierPercent: activity.fundingSupplierPercent ?? null,
    } as DiscountGrantInput;
}
