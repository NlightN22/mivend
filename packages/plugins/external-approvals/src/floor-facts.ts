export interface FloorLineFacts {
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    floorPrice: number | null;
    purchasePrice: number | null;
}

export interface FloorFacts {
    orderUuid: string;
    orderCode: string;
    currency: string;
    counterpartyErpId: string;
    counterpartyName: string;
    managerErpId: string;
    lines: FloorLineFacts[];
}

export const FLOOR_NO_FLOOR_CODE = 'FLOOR_NO_FLOOR_LINE';
export const FLOOR_NO_PRODUCT_ID_CODE = 'FLOOR_PRODUCT_WITHOUT_ERP_ID';

// The approvals service accepts a line without a floor only after it ships; flip this then.
export const SEND_NO_FLOOR_LINES = false;

interface StatusLine {
    status: 'ok' | 'below-floor' | 'no-floor';
    productId: string | null;
}

// A partial request would hide a floor-less line, so any such line holds the whole order for a manager.
export function planFloorRequest<T extends StatusLine>(
    lines: T[],
): { kind: 'none' } | { kind: 'request'; lines: T[] } | { kind: 'manager-decision'; code: string } {
    const flagged = lines.filter(l => l.status !== 'ok');
    if (flagged.length === 0) return { kind: 'none' };
    if (!SEND_NO_FLOOR_LINES && flagged.some(l => l.status === 'no-floor')) {
        return { kind: 'manager-decision', code: FLOOR_NO_FLOOR_CODE };
    }
    if (flagged.some(l => l.productId === null)) {
        return { kind: 'manager-decision', code: FLOOR_NO_PRODUCT_ID_CODE };
    }
    return { kind: 'request', lines: flagged };
}
