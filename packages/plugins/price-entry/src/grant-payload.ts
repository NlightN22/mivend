import type { RequestContext } from '@vendure/core';

import { benefitTypeOf } from './discount-benefit';
import type { DiscountGrantInput, DiscountGrantPayload } from './discount-grant.types';

export function buildGrantPayload(
    ctx: RequestContext,
    input: DiscountGrantInput,
    ids: string[],
    approvalPercent: number | null,
    floorLines: NonNullable<DiscountGrantPayload['floorLines']>,
): DiscountGrantPayload {
    const needsFloorApproval = floorLines.length > 0;
    return {
        ...input,
        benefitType: benefitTypeOf(input),
        ...(approvalPercent !== null && { approvalPercent }),
        facetCode: input.facetCode ?? null,
        facetValueCode: input.facetValueCode ?? null,
        minWeightKg: input.minWeightKg ?? null,
        minAmount: input.minAmount ?? null,
        ...(input.ladder?.metric === 'amount' &&
            !input.currencyCode && { currencyCode: ctx.channel.defaultCurrencyCode }),
        supersedesDiscountRuleId: input.supersedesDiscountRuleId ?? null,
        counterpartyIds: ids,
        requestedByJustification: input.justification,
        allowsBelowFloor: needsFloorApproval,
        ...(needsFloorApproval && { floorLines }),
    };
}
