import {
    counterpartyPart,
    documentUrlFor,
    initiatorFor,
    kopecksToDecimal,
    nonNegative,
} from './credit-request-body';
import type { CounterpartyPart } from './credit-request-body';
import { documentNumberOf } from './request-links';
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
    documentNumber?: string;
    documentUrl?: string;
    counterparty?: CounterpartyPart;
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
    return Math.min(100, percent);
}

export function buildDiscountRequestBody(
    facts: DiscountFacts,
    version: number,
    options: { sourceId: string; managerPublicUrl?: string },
): DiscountApprovalBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const documentNumber = documentNumberOf(facts.orderCode);
    const lines = [...facts.lines]
        .sort((a, b) => Number(a.lineId) - Number(b.lineId))
        .map(l => {
            const referencePrice = kopecksToDecimal(l.reference);
            const effectivePrice = nonNegative(kopecksToDecimal(l.effective));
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
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        ...(facts.counterparty && {
            counterparty: counterpartyPart(
                facts.counterparty.id,
                facts.counterparty.name,
                facts.counterparty.internalId,
                options.managerPublicUrl,
            ),
        }),
        discountLines: lines,
    };
}
