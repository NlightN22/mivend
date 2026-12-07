import type { ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { ShippingMethod } from '@vendure/core';
import type { Finding } from '@mivend/plugin-checks';
import type { TradingPointService } from '@mivend/plugin-counterparty';

import { FREIGHT_SHIPPING_METHOD_CODE } from './constants';

export const FREIGHT_TRADING_POINT = 'delivery.freight-trading-point';

interface FreightDeps {
    connection: Pick<TransactionalConnection, 'getRepository'>;
    tradingPoints: Pick<TradingPointService, 'getPreferredForCustomer' | 'findById'>;
}

export async function isFreightOrder(
    deps: Pick<FreightDeps, 'connection'>,
    ctx: RequestContext,
    shippingMethodIds: ID[],
): Promise<boolean> {
    if (shippingMethodIds.length === 0) return false;
    const methods = await deps.connection
        .getRepository(ctx, ShippingMethod)
        .findByIds(shippingMethodIds);
    return methods.some(m => m.code === FREIGHT_SHIPPING_METHOD_CODE);
}

// True when the order ships by freight but the customer has no active, visible trading point to ship to.
// A customer-added point the ERP has not confirmed yet is judged by FREIGHT_POINT_UNCONFIRMED instead.
export async function hasFreightWithoutTradingPoint(
    deps: FreightDeps,
    ctx: RequestContext,
    // placedPointId: the point stored on a placed order (null = none); undefined while it is still a cart.
    order: { customerId: ID | null; shippingMethodIds: ID[]; placedPointId?: string | null },
): Promise<boolean> {
    if (!(await isFreightOrder(deps, ctx, order.shippingMethodIds))) return false;
    let point = null;
    if (order.placedPointId !== undefined) {
        point = order.placedPointId
            ? await deps.tradingPoints.findById(ctx, order.placedPointId)
            : null;
        if (point?.customerOwned) return false;
    } else if (order.customerId) {
        point = await deps.tradingPoints.getPreferredForCustomer(ctx, order.customerId);
    }
    return !point || !point.isActive || point.customerStatus !== 'active';
}

export function evaluateFreightTradingPoint(gap: boolean): Finding[] {
    return gap
        ? [
              {
                  severity: 'error',
                  messageKey: 'delivery.freight-trading-point.missing',
                  facts: { reason: 'no-active-trading-point' },
              },
          ]
        : [];
}
