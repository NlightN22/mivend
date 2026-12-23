import {
    counterpartyPart,
    documentUrlFor,
    initiatorFor,
    kopecksToDecimal,
} from './credit-request-body';
import type { CounterpartyPart } from './credit-request-body';
import { floorBreakdownOf } from './floor-breakdown';
import type { AppliedDiscount, FloorBreakdown } from './floor-breakdown';
import { percentOf } from './discount-request-body';
import { documentNumberOf } from './request-links';
import { buildTurnoverLinks } from './turnover-links';
import type { TurnoverLinks } from './turnover-links';
import type { FloorFacts, FloorLineFacts } from './floor-facts';
import { FLOOR_APPROVAL_TYPE } from './types';
import type { UserRef } from './types';

export interface FloorApprovalBody extends TurnoverLinks {
    source: string;
    approvalType: typeof FLOOR_APPROVAL_TYPE;
    documentId: string;
    documentVersion: number;
    initiator: UserRef;
    documentNumber?: string;
    // Contract 6.20.0: absent means an order; the approver's card words the document by it.
    documentKind?: 'order' | 'discount-grant';
    counterparty?: CounterpartyPart;
    // One approval for a document on several counterparties (contract 8.0.0); never together with counterparty.
    counterparties?: CounterpartyPart[];
    currency: string;
    documentUrl?: string;
    lines: Array<{
        productId: string;
        productName: string;
        quantity: number;
        price: number;
        discountPercent: number;
        floorPrice?: number;
        purchasePrice?: number;
        reason: 'below-floor' | 'no-floor';
        floorBreakdown?: FloorBreakdown;
        appliedDiscounts?: AppliedDiscount[];
        purchases?: Array<{ period: string; quantity: number; amount: number }>;
    }>;
    clientPurchases?: {
        clientUrl?: string;
        periods: Array<{
            code: string;
            from: string;
            to: string;
            amount: number;
            ordersCount: number;
        }>;
    };
}

// Zero when the reference price is unknown or not above the price; the card compares it with the limit.
export function floorDiscountPercent(reference: number | null, price: number): number {
    if (reference === null || reference <= 0) return 0;
    const percent = percentOf(kopecksToDecimal(reference), kopecksToDecimal(price));
    return Math.max(0, percent);
}

// Only the computed floor and purchase price leave; the multiplier never does.
export function buildFloorRequestBody(
    facts: FloorFacts,
    version: number,
    options: { sourceId: string; managerPublicUrl?: string },
): FloorApprovalBody {
    const documentUrl = documentUrlFor(options.managerPublicUrl, facts.orderCode);
    const documentNumber = documentNumberOf(facts.orderCode);
    return {
        source: options.sourceId,
        approvalType: FLOOR_APPROVAL_TYPE,
        documentId: facts.orderUuid,
        documentVersion: version,
        initiator: initiatorFor(facts.managerErpId),
        ...(documentNumber && { documentNumber }),
        counterparty: counterpartyPart(
            facts.counterpartyErpId,
            facts.counterpartyName,
            facts.counterpartyId,
            options.managerPublicUrl,
        ),
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...buildTurnoverLinks(options.managerPublicUrl, {
            customer: facts.counterpartyName,
            brands: facts.lines.map(l => l.manufacturerName),
            products: facts.lines.map(l => l.translatedName ?? ''),
        }),
        ...(facts.clientPurchases && { clientPurchases: facts.clientPurchases }),
        lines: facts.lines.map(l => ({
            productId: l.productId,
            productName: l.productName,
            quantity: l.quantity,
            price: kopecksToDecimal(l.unitPrice),
            discountPercent: floorDiscountPercent(l.referencePrice, l.unitPrice),
            ...(l.floorPrice === null
                ? { reason: 'no-floor' as const }
                : { reason: 'below-floor' as const, floorPrice: kopecksToDecimal(l.floorPrice) }),
            ...(l.purchasePrice !== null && { purchasePrice: kopecksToDecimal(l.purchasePrice) }),
            ...(l.floorPrice !== null && {
                floorBreakdown: floorBreakdownOf(
                    l.floorPrice,
                    {
                        reserve: l.rebateReserve,
                        refs: l.rebateRefs,
                    },
                    options.managerPublicUrl,
                ),
            }),
            ...(l.appliedDiscounts?.length && { appliedDiscounts: l.appliedDiscounts }),
            ...(purchasesOf(l.purchases) && { purchases: purchasesOf(l.purchases) }),
        })),
    };
}

// Work takes quantity and amount >= 0 and wants an unknown fact absent: a period netted negative by returns is left out.
function purchasesOf(
    purchases: FloorLineFacts['purchases'],
): Array<{ period: string; quantity: number; amount: number }> | undefined {
    const kept = (purchases ?? [])
        .filter(p => p.quantity >= 0 && p.amountKopecks >= 0)
        .map(p => ({
            period: p.period,
            quantity: p.quantity,
            amount: kopecksToDecimal(p.amountKopecks),
        }));
    return kept.length > 0 ? kept : undefined;
}
