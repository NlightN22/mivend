import { adminApi } from './client';
import { OrderLineDiscountsDocument } from './generated/graphql';

export interface LineDiscount {
    percent: number | null;
}

// The server's discount percent (from the customer's base price) per order line.
export async function fetchLineDiscounts(orderId: string): Promise<Map<string, LineDiscount>> {
    const rows = (await adminApi(OrderLineDiscountsDocument, { orderId })).orderLineDiscountLimits;
    return new Map(rows.map(r => [r.orderLineId, { percent: r.discountPercent }]));
}
