import type { Injector, OrderProcess, OrderState } from '@vendure/core';
import { Order, ShippingLine, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, TradingPointService } from '@mivend/plugin-counterparty';
import { findBounded, hasFreightShippingLine } from 'shared';

import './types';

export const FOREIGN_POINT_MESSAGE =
    'The trading point of this order belongs to another client; choose one of the order client.';

let connection: TransactionalConnection;
let tradingPoints: TradingPointService;
let counterparties: CounterpartyService;

// Integrity only: a missing or unusable point holds the order (`delivery.freight-trading-point`), it never refuses it.
export const freightPointGuard: OrderProcess<OrderState> = {
    init(injector: Injector) {
        connection = injector.get(TransactionalConnection);
        tradingPoints = injector.get(TradingPointService);
        counterparties = injector.get(CounterpartyService);
    },
    async onTransitionStart(fromState, toState, { ctx, order }) {
        const placement =
            toState === 'ArrangingPayment' &&
            (fromState === 'AddingItems' || fromState === 'Draft');
        // The shipping method can still change in ArrangingPayment, so the rule is checked again on payment.
        const payment =
            fromState === 'ArrangingPayment' &&
            (toState === 'PaymentAuthorized' || toState === 'PaymentSettled');
        if (!placement && !payment) return;
        const lines = await findBounded(connection.getRepository(ctx, ShippingLine), {
            where: { order: { id: order.id } },
            relations: ['shippingMethod'],
        });
        if (!hasFreightShippingLine(lines) || !order.customerId) return;
        const fresh = await connection
            .getRepository(ctx, Order)
            .findOne({ where: { id: order.id }, loadEagerRelations: false });
        const pointId = fresh?.customFields?.tradingPointId;
        const point = pointId ? await tradingPoints.findById(ctx, pointId) : null;
        if (!point) return;
        const counterparty = await counterparties.getForCustomer(ctx, order.customerId);
        if (!counterparty || String(counterparty.id) !== String(point.counterpartyId)) {
            return FOREIGN_POINT_MESSAGE;
        }
    },
};
