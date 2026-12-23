import { counterpartyPart, initiatorFor, kopecksToDecimal } from '../credit-request-body';
import { floorBreakdownOf } from '../floor-breakdown';
import { floorDiscountPercent } from '../floor-request-body';
import type { FloorApprovalBody } from '../floor-request-body';
import { documentNumberOf, httpsLink } from '../request-links';
import { FLOOR_APPROVAL_TYPE } from '../types';

export interface GrantFloorLineFacts {
    productId: string;
    productName: string;
    referencePrice: number;
    unitPrice: number;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve?: number;
    rebateRefs?: Array<{ number: string; ratePercent: number }>;
    reason: 'below-floor' | 'no-floor';
}

export interface GrantFloorFacts {
    documentPath?: string;
    grantRequestUuid: string;
    version: number;
    number: string;
    initiatorErpId: string;
    currency: string;
    counterparty: { id: number; erpId: string; name: string };
    lines: GrantFloorLineFacts[];
}

// The approvals service keys an approval by (source, type, documentId) and a newer version cancels the open one, so each counterparty gets its own stable documentId.
export const floorDocumentKey = (grantRequestUuid: string, counterpartyId: number): string =>
    `${grantRequestUuid}:${counterpartyId}`;

// The same body as an order's floor approval; a grant has no quantity, so a line asks about one unit.
export function buildGrantFloorBody(
    facts: GrantFloorFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): FloorApprovalBody {
    const documentUrl = httpsLink(options.managerPublicUrl, facts.documentPath ?? '/discounts');
    const documentNumber = documentNumberOf(facts.number);
    return {
        source: options.sourceId,
        approvalType: FLOOR_APPROVAL_TYPE,
        documentId: floorDocumentKey(facts.grantRequestUuid, facts.counterparty.id),
        documentVersion: facts.version,
        documentKind: 'discount-grant',
        initiator: initiatorFor(facts.initiatorErpId),
        ...(documentNumber && { documentNumber }),
        ...(documentUrl && { documentUrl }),
        counterparty: counterpartyPart(
            facts.counterparty.erpId,
            facts.counterparty.name,
            facts.counterparty.id,
            options.managerPublicUrl,
        ),
        currency: facts.currency,
        lines: facts.lines.map(l => ({
            productId: l.productId,
            productName: l.productName,
            quantity: 1,
            price: kopecksToDecimal(l.unitPrice),
            discountPercent: floorDiscountPercent(l.referencePrice, l.unitPrice),
            reason: l.reason,
            ...(l.reason === 'below-floor' &&
                l.floorPrice !== null && { floorPrice: kopecksToDecimal(l.floorPrice) }),
            ...(l.purchasePrice !== null && { purchasePrice: kopecksToDecimal(l.purchasePrice) }),
            ...(l.reason === 'below-floor' &&
                l.floorPrice !== null && {
                    floorBreakdown: floorBreakdownOf(l.floorPrice, {
                        reserve: l.rebateReserve,
                        refs: l.rebateRefs,
                    }),
                }),
        })),
    };
}
