import type { Injector, OrderProcess, OrderState } from '@vendure/core';
import { Order, ShippingLine, TransactionalConnection } from '@vendure/core';
import {
    CounterpartyService,
    PartnerSiteService,
    TradingPointService,
} from '@mivend/plugin-counterparty';
import { findBounded, hasFreightShippingLine } from 'shared';

import './types';

export const FOREIGN_POINT_MESSAGE =
    'The trading point of this order belongs to another client; choose one of the order client.';

let connection: TransactionalConnection;
let tradingPoints: TradingPointService;
let counterparties: CounterpartyService;
let partnerSites: PartnerSiteService;

// Integrity only: a missing or unusable point holds the order (`delivery.freight-trading-point`), it never refuses it.
export const freightPointGuard: OrderProcess<OrderState> = {
    init(injector: Injector) {
        connection = injector.get(TransactionalConnection);
        tradingPoints = injector.get(TradingPointService);
        counterparties = injector.get(CounterpartyService);
        partnerSites = injector.get(PartnerSiteService);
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
        if (!counterparty) return FOREIGN_POINT_MESSAGE;
        if (String(counterparty.id) === String(point.counterpartyId)) return;
        // ADR-001 (#519): any site of the order's partner is allowed, another partner's is not.
        if (!(await partnerSites.isSiteOfPartner(ctx, counterparty.id, point.id)))
            return FOREIGN_POINT_MESSAGE;
    },
};
