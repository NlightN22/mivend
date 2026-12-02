import { adminApi } from './client';
import { RequestPriceAdjustmentDocument } from './generated/graphql';

export async function requestPriceAdjustment(
    orderId: string,
    orderLineId: string,
    requestedPrice: number,
    justification?: string,
): Promise<void> {
    await adminApi(RequestPriceAdjustmentDocument, {
        orderId,
        orderLineId,
        requestedPrice,
        justification,
    });
}
