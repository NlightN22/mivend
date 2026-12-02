export interface DiscountLineFacts {
    lineId: string;
    productErpId: string;
    reference: number;
    effective: number;
}

export interface DiscountFacts {
    orderUuid: string;
    orderCode: string;
    currency: string;
    counterparty: { id: string; name: string; internalId?: number } | null;
    initiatorErpId: string;
    lines: DiscountLineFacts[];
}

export const DISCOUNT_NO_PRODUCT_ID_CODE = 'DISCOUNT_PRODUCT_WITHOUT_ERP_ID' as const;
export const DISCOUNT_NO_MANAGER_CODE = 'DISCOUNT_NO_MANAGER' as const;

interface SetterLine {
    setterErpId: string | null;
}

// One initiator per request: a single known setter, otherwise the assigned manager (the stricter, order-wide owner).
export function chooseInitiator(lines: SetterLine[], managerErpId: string | null): string | null {
    const setters = new Set(lines.map(l => l.setterErpId));
    const [only] = setters;
    return setters.size === 1 && only ? only : managerErpId;
}
