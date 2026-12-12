import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { OrderService, RequestContext, TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import {
    LINE_DISCOUNT_RELATIONS,
    LineDiscountService,
    isManualPrice,
} from './line-discount.service';
import { OrderDiscountService } from './order-discount.service';
import { PriceDecisionTrace } from './price-decision-trace.entity';
import { decisionHash, manualRow, pricedRow, type TraceRow } from './price-decision-trace-rows';
import './types';

@Injectable()
export class PriceDecisionTraceService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private orderDiscounts: OrderDiscountService,
        private lineDiscounts: LineDiscountService,
    ) {}

    // Under the order lock, from the rows as they are now; the same decision as the newest set inserts nothing.
    capture(ctx: RequestContext, orderId: ID): Promise<void> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            const order = await this.orderService.findOne(txCtx, orderId, LINE_DISCOUNT_RELATIONS);
            if (!order?.customFields.uuid) return;
            if ((order.customFields as { isExternal?: boolean }).isExternal) return;
            const traces = await this.orderDiscounts.traceFor(txCtx, order);
            const manual = order.lines.some(isManualPrice)
                ? new Map((await this.lineDiscounts.forOrder(txCtx, order)).map(d => [d.lineId, d]))
                : new Map();
            const rows: TraceRow[] = [];
            for (const line of order.lines) {
                const edited = manual.get(String(line.id));
                const trace = traces.get(String(line.id));
                if (isManualPrice(line) && edited) rows.push(manualRow(order, line, edited));
                else if (trace) rows.push(pricedRow(order, line, trace));
            }
            if (rows.length === 0) return;
            const orderHash = decisionHash(order, rows);
            const repo = this.connection.getRepository(txCtx, PriceDecisionTrace);
            const newest = await repo.findOne({
                where: { orderUuid: rows[0].orderUuid },
                order: { confirmationNo: 'DESC' },
                select: { confirmationNo: true, orderHash: true },
            });
            if (newest?.orderHash === orderHash) return;
            const confirmationNo = (newest?.confirmationNo ?? 0) + 1;
            await repo
                .createQueryBuilder()
                .insert()
                .values(rows.map(r => ({ ...r, confirmationNo, orderHash })))
                .execute();
        });
    }
}
