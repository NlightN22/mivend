import { Injectable, OnModuleInit } from '@nestjs/common';
import { Order, TransactionalConnection } from '@vendure/core';
import { CheckRegistry } from '@mivend/plugin-checks';
import { TradingPointService } from '@mivend/plugin-counterparty';

import {
    FREIGHT_POINT_UNCONFIRMED,
    evaluateFreightPointUnconfirmed,
    findUnconfirmedFreightPointId,
} from './freight-point-unconfirmed.check';
import { isPlaced } from './freight-trading-point.registrar';
import type { PointFields } from './freight-trading-point.registrar';

// Placed orders only, like the missing-point check; the customer is never stopped at checkout.
@Injectable()
export class FreightPointUnconfirmedRegistrar implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private connection: TransactionalConnection,
        private tradingPoints: TradingPointService,
    ) {}

    onModuleInit(): void {
        this.registry.registerCheck<{ orderId: string }>({
            code: FREIGHT_POINT_UNCONFIRMED,
            subjectType: 'order',
            stages: ['pre-reserve', 'pre-send-to-erp', 'on-edit'],
            hard: true,
            description:
                "A courier order's trading point was added by the customer and has no ERP id yet.",
            stageDefaults: {
                'pre-reserve': 'hold',
                'pre-send-to-erp': 'hold',
                'on-edit': 'warn',
            },
            evaluate: async (subject, { ctx }) => {
                const order = await this.connection
                    .getRepository(ctx, Order)
                    .findOne({ where: { id: subject.orderId }, relations: ['shippingLines'] });
                if (!order || !isPlaced(order)) return [];
                const pointId = await findUnconfirmedFreightPointId(
                    { connection: this.connection, tradingPoints: this.tradingPoints },
                    ctx,
                    {
                        placedPointId:
                            (order.customFields as PointFields | undefined)?.tradingPointId ?? null,
                        shippingMethodIds: order.shippingLines
                            .map(l => l.shippingMethodId)
                            .filter((id): id is NonNullable<typeof id> => id != null),
                    },
                );
                return evaluateFreightPointUnconfirmed(pointId, order.orderPlacedAt ?? null);
            },
        });
    }
}
