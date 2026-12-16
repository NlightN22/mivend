import type { AppliedDiscount, FloorBreakdown } from './floor-breakdown';
import type { ClientPurchasesFact, LinePurchaseFact } from './floor-purchases';

export interface FloorLineFacts {
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    referencePrice: number | null;
    floorPrice: number | null;
    purchasePrice: number | null;
    rebateReserve?: number;
    rebateRefs?: FloorBreakdown['rebateRefs'];
    manufacturerName?: string | null;
    translatedName?: string | null;
    purchases?: LinePurchaseFact[];
    appliedDiscounts?: AppliedDiscount[];
}

export interface FloorFacts {
    orderUuid: string;
    orderCode: string;
    currency: string;
    counterpartyId?: number;
    counterpartyErpId: string;
    counterpartyName: string;
    managerErpId: string;
    lines: FloorLineFacts[];
    clientPurchases?: ClientPurchasesFact;
}

export const FLOOR_NO_PRODUCT_ID_CODE = 'FLOOR_PRODUCT_WITHOUT_ERP_ID' as const;
export const FLOOR_NO_MANAGER_CODE = 'FLOOR_NO_MANAGER' as const;

interface StatusLine {
    status: 'ok' | 'below-floor' | 'no-floor';
    productId: string | null;
}

// Below-floor and floor-less lines go in one request; a product without an ERP id holds the order.
export function planFloorRequest<T extends StatusLine>(
    lines: T[],
):
    | { kind: 'none' }
    | { kind: 'request'; lines: T[] }
    | { kind: 'manager-decision'; code: typeof FLOOR_NO_PRODUCT_ID_CODE } {
    const flagged = lines.filter(l => l.status !== 'ok');
    if (flagged.length === 0) return { kind: 'none' };
    if (flagged.some(l => l.productId === null)) {
        return { kind: 'manager-decision', code: FLOOR_NO_PRODUCT_ID_CODE };
    }
    return { kind: 'request', lines: flagged };
}
