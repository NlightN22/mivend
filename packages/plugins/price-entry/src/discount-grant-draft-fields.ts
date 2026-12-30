import type { RequestContext } from '@vendure/core';

import { benefitTypeOf } from './discount-benefit';
import type { DiscountGrantRequest } from './discount-grant-request.entity';
import type {
    DiscountGrantWorkRequestService,
    ResolvedCommitment,
} from './discount-grant-work-request.service';
import type { DiscountGrantDraftInput, DiscountGrantInput } from './discount-grant.types';
import type { DiscountRegistryEntryInput } from './discount-registry.service';
import { topStepPercent } from './special-terms-validation';

export interface DraftValues {
    commitment: ResolvedCommitment | null;
}

const counterparties = (input: DiscountGrantDraftInput): string[] => [
    ...new Set((input.counterpartyIds ?? []).map(String)),
];

// The request columns of a saved draft; the commitment is checked against the counterparties picked so far.
export async function draftValues(
    work: DiscountGrantWorkRequestService,
    ctx: RequestContext,
    input: DiscountGrantDraftInput,
): Promise<DraftValues & { row: Partial<DiscountGrantRequest> }> {
    const ids = counterparties(input);
    await work.assertCounterparties(ctx, ids);
    await work.assertParties(ctx, ids, input.partnerId, false);
    const commitment = await work.resolveCommitment(ctx, input.contractCommitmentId, ids);
    return {
        commitment,
        row: {
            draft: { ...input, counterpartyIds: ids },
            title: input.title?.trim() || null,
            allowsBelowFloor: input.allowsBelowFloor ?? false,
            contractCommitmentId: commitment?.id ?? null,
            commitmentExceptionReason: input.commitmentExceptionReason?.trim() || null,
        },
    };
}

export function draftEntryFields(
    request: DiscountGrantRequest,
    input: DiscountGrantDraftInput,
    { commitment }: DraftValues,
    actor: { administratorId: string; name: string },
): DiscountRegistryEntryInput {
    return {
        status: 'draft',
        grantRequestId: request.id,
        ruleErpId: request.ruleErpId,
        number: request.number,
        priceTypeCode: input.priceTypeCode || null,
        facetCode: input.facetCode || null,
        facetValueCode: input.facetValueCode || null,
        percent:
            benefitTypeOf(input) === 'fixed-price'
                ? null
                : (input.percent ?? topStepPercent(input.ladder)),
        ladder: input.ladder ?? null,
        benefitType: benefitTypeOf(input),
        fixedPrice: input.fixedPrice ?? null,
        currencyCode: input.currencyCode || null,
        productIds: input.productIds?.length ? input.productIds.map(String) : null,
        validFrom: input.validFrom ? new Date(input.validFrom) : null,
        validTo: input.validTo ? new Date(input.validTo) : null,
        justification: input.justification ?? null,
        counterpartyIds: counterparties(input),
        partnerId: input.partnerId ?? null,
        title: request.title,
        contractCommitmentId: commitment?.id ?? null,
        contractNumber: commitment?.contractNumber ?? null,
        commitmentNumber: commitment?.number ?? null,
        commitmentExceptionReason: request.commitmentExceptionReason,
        commitmentMissAction: input.commitmentMissAction ?? null,
        commitmentLevel: input.commitmentLevel ?? null,
        allowsBelowFloor: request.allowsBelowFloor,
        fundingOwnPercent: input.fundingOwnPercent ?? null,
        fundingSupplierPercent: input.fundingSupplierPercent ?? null,
        template: input.template ?? null,
        initiator: { administratorId: actor.administratorId, name: actor.name },
    };
}

// What is still missing stays empty, so the filing checks refuse it by name.
export function submittedInput(draft: DiscountGrantDraftInput): DiscountGrantInput {
    return {
        ...draft,
        priceTypeCode: draft.priceTypeCode ?? '',
        percent: draft.percent ?? 0,
        ladder: draft.ladder ?? null,
        validFrom: draft.validFrom ?? '',
        validTo: draft.validTo ?? '',
        justification: draft.justification ?? '',
        allowsBelowFloor: draft.allowsBelowFloor ?? false,
    };
}
