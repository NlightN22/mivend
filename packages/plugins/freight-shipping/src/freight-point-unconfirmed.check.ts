import type { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import type { Finding } from '@mivend/plugin-checks';
import type { TradingPointService } from '@mivend/plugin-counterparty';

import { isFreightOrder } from './freight-trading-point.check';

export const FREIGHT_POINT_UNCONFIRMED = 'delivery.freight-point-unconfirmed';

interface UnconfirmedDeps {
    connection: Pick<TransactionalConnection, 'getRepository'>;
    tradingPoints: Pick<TradingPointService, 'findById'>;
}

// A customer-added point has no ERP id yet, so the courier order cannot be sent with it.
export async function findUnconfirmedFreightPointId(
    deps: UnconfirmedDeps,
    ctx: RequestContext,
    order: { placedPointId: string | null; shippingMethodIds: ID[] },
): Promise<string | null> {
    if (!order.placedPointId) return null;
    if (!(await isFreightOrder(deps, ctx, order.shippingMethodIds))) return null;
    const point = await deps.tradingPoints.findById(ctx, order.placedPointId);
    return point?.customerOwned ? order.placedPointId : null;
}

export function evaluateFreightPointUnconfirmed(
    tradingPointId: string | null,
    placedAt: Date | null,
): Finding[] {
    if (!tradingPointId) return [];
    return [
        {
            severity: 'error',
            messageKey: 'delivery.freight-point-unconfirmed.waiting',
            facts: {
                reason: 'trading-point-unconfirmed',
                tradingPointId,
                placedAt: placedAt ? placedAt.toISOString() : null,
            },
        },
    ];
}
