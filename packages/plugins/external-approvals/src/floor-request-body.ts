import { documentUrlFor, initiatorFor, kopecksToDecimal } from './credit-request-body';
import type { FloorFacts } from './floor-facts';
import { FLOOR_APPROVAL_TYPE } from './types';
import type { UserRef } from './types';

export interface FloorApprovalBody {
    source: string;
    approvalType: typeof FLOOR_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    counterparty: { id: string; name: string };
    currency: string;
    documentUrl?: string;
    lines: Array<{
        productId: string;
        productName: string;
        quantity: number;
        price: number;
        floorPrice?: number;
        purchasePrice?: number;
        reason: 'below-floor' | 'no-floor';
    }>;
}

// Only the computed floor and purchase price leave; the multiplier never does.
export function buildFloorRequestBody(
    facts: FloorFacts,
    version: number,
    options: { sourceId: string; managerPublicUrl?: string },
): FloorApprovalBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    return {
        source: options.sourceId,
        approvalType: FLOOR_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: initiatorFor(facts.managerErpId),
        counterparty: { id: facts.counterpartyErpId, name: facts.counterpartyName },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        lines: facts.lines.map(l => ({
            productId: l.productId,
            productName: l.productName,
            quantity: l.quantity,
            price: kopecksToDecimal(l.unitPrice),
            ...(l.floorPrice === null
                ? { reason: 'no-floor' as const }
                : { reason: 'below-floor' as const, floorPrice: kopecksToDecimal(l.floorPrice) }),
            ...(l.purchasePrice !== null && { purchasePrice: kopecksToDecimal(l.purchasePrice) }),
        })),
    };
}
