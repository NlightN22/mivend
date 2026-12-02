import { documentUrlFor, initiatorFor, kopecksToDecimal } from './credit-request-body';
import type { DiscountFacts } from './discount-facts';
import { DISCOUNT_APPROVAL_TYPE } from './types';
import type { UserRef } from './types';

export interface DiscountApprovalBody {
    source: string;
    approvalType: typeof DISCOUNT_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    documentUrl?: string;
    counterparty?: { id: string; name: string };
    discountLines: Array<{
        lineId: string;
        productErpId: string;
        referencePrice: number;
        effectivePrice: number;
        percent: number;
    }>;
}

// Work recomputes the percent from the prices it receives, so it is derived from the same rounded decimals.
export function percentOf(referencePrice: number, effectivePrice: number): number {
    const percent = Math.round(((referencePrice - effectivePrice) / referencePrice) * 10000) / 100;
    return Math.min(100, Math.max(0.01, percent));
}

export function buildDiscountRequestBody(
    facts: DiscountFacts,
    version: number,
    options: { sourceId: string; managerPublicUrl?: string },
): DiscountApprovalBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const lines = [...facts.lines]
        .sort((a, b) => Number(a.lineId) - Number(b.lineId))
        .map(l => {
            const referencePrice = kopecksToDecimal(l.reference);
            const effectivePrice = Math.max(0, kopecksToDecimal(l.effective));
            return {
                lineId: l.lineId,
                productErpId: l.productErpId,
                referencePrice,
                effectivePrice,
                percent: percentOf(referencePrice, effectivePrice),
            };
        });
    return {
        source: options.sourceId,
        approvalType: DISCOUNT_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: initiatorFor(facts.initiatorErpId),
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...(facts.counterparty && { counterparty: facts.counterparty }),
        discountLines: lines,
    };
}
