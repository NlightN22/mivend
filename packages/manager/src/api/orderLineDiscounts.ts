import { adminApi } from './client';
import { OrderLineDiscountsDocument } from './generated/graphql';

export interface LineDiscount {
    percent: number | null;
    referencePrice: number;
    unitPrice: number;
}

// The server's discount per order line, measured from the price before commercial rules.
export async function fetchLineDiscounts(orderId: string): Promise<Map<string, LineDiscount>> {
    const rows = (await adminApi(OrderLineDiscountsDocument, { orderId })).orderLineDiscounts;
    return new Map(
        rows.map(({ orderLineId, discountPercent, referencePrice, unitPrice }) => [
            orderLineId,
            { percent: discountPercent, referencePrice, unitPrice },
        ]),
    );
}
