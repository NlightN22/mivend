import { ref, type Ref } from 'vue';
import { shopApi } from '../../api/client';
import {
    OrderGrantedDiscountsDocument,
    type OrderGrantedDiscountsQuery,
} from '../../api/generated/graphql';

export type GrantedDiscountShipment =
    OrderGrantedDiscountsQuery['grantedDiscountsForOrder'][number];

export function shipmentTotalMinor(shipment: Pick<GrantedDiscountShipment, 'items'>): number {
    return shipment.items.reduce((sum, item) => sum + item.amountMinor, 0);
}

// A shipment without rows has nothing to show; the server already keeps other customers' orders out.
export function visibleShipments(shipments: GrantedDiscountShipment[]): GrantedDiscountShipment[] {
    return shipments.filter(s => s.items.length > 0);
}

export function useGrantedDiscounts(): {
    shipments: Ref<GrantedDiscountShipment[]>;
    load: (orderId: string) => Promise<void>;
} {
    const shipments = ref<GrantedDiscountShipment[]>([]);
    let latest = 0;

    async function load(orderId: string): Promise<void> {
        const request = ++latest;
        try {
            const result = await shopApi(OrderGrantedDiscountsDocument, { orderId });
            if (request === latest)
                shipments.value = visibleShipments(result.grantedDiscountsForOrder);
        } catch (e) {
            console.error('[useGrantedDiscounts]', e);
            if (request === latest) shipments.value = [];
        }
    }

    return { shipments, load };
}
