import { toMinorUnits } from 'shared';

export interface GrantedDiscountFactRow {
    documentErpId: string;
    documentNumber: string;
    documentDate: Date | null;
    currencyCode: string | null;
    productErpId: string;
    productId: string | null;
    productName: string | null;
    sku: string | null;
    discountAmount: number;
}

export interface GrantedDiscountItem {
    productId: string | null;
    productName: string | null;
    sku: string | null;
    amountMinor: number;
}

export interface GrantedDiscountShipment {
    documentNumber: string;
    documentDate: Date | null;
    currencyCode: string | null;
    items: GrantedDiscountItem[];
}

// Each fact is converted to minor units first, then summed per product: a product on two order lines gives one row.
export function groupGrantedDiscounts(rows: GrantedDiscountFactRow[]): GrantedDiscountShipment[] {
    const shipments = new Map<string, GrantedDiscountShipment>();
    const items = new Map<string, GrantedDiscountItem>();
    for (const row of rows) {
        let shipment = shipments.get(row.documentErpId);
        if (!shipment) {
            shipment = {
                documentNumber: row.documentNumber,
                documentDate: row.documentDate,
                currencyCode: row.currencyCode,
                items: [],
            };
            shipments.set(row.documentErpId, shipment);
        }
        const key = `${row.documentErpId}\u0000${row.productErpId}`;
        const existing = items.get(key);
        const minor = toMinorUnits(row.discountAmount);
        if (existing) {
            existing.amountMinor += minor;
            continue;
        }
        const item: GrantedDiscountItem = {
            productId: row.productId,
            productName: row.productName,
            sku: row.sku,
            amountMinor: minor,
        };
        items.set(key, item);
        shipment.items.push(item);
    }
    return [...shipments.values()];
}
