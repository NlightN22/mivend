import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { Order, OrderService, RequestContext, TransactionalConnection } from '@vendure/core';
import { KEYSET_CEILING, findBounded, withAggregateLock } from 'shared';

import {
    LINE_DISCOUNT_RELATIONS,
    LineDiscountService,
    isManualPrice,
} from './line-discount.service';
import { OrderDiscountService } from './order-discount.service';
import { PriceDecisionTrace } from './price-decision-trace.entity';
import type { LineTrace } from './price-trace';
import './types';

type TraceRow = Omit<PriceDecisionTrace, 'id' | 'createdAt' | 'updatedAt' | 'assignUuid'>;

function pricedRow(
    order: Order,
    line: Order['lines'][number],
    trace: LineTrace,
): Omit<TraceRow, 'orderVersion'> {
    const { winner } = trace;
    return {
        uuid: randomUUID(),
        orderId: Number(order.id),
        orderUuid: order.customFields.uuid as string,
        orderLineId: Number(line.id),
        kind: winner?.kind ?? 'none',
        ruleId: winner?.ruleId ?? null,
        ruleVersion: winner?.ruleVersion ?? null,
        priceTypeCode: trace.priceTypeCode,
        basePrice: trace.basePrice,
        percent: trace.percent,
        unitPrice: trace.customerPrice,
        quantity: line.quantity,
        unitAmount: trace.basePrice - trace.customerPrice,
        candidates: trace.candidates,
        candidatesTruncated: trace.truncated,
    };
}

// The version names what was decided, so a repeat of the same decision is ignored and a changed one is kept beside the old.
function versionOf(rows: Array<Omit<TraceRow, 'orderVersion'>>): string {
    const parts = rows.map(r => [
        r.orderLineId,
        r.kind,
        r.ruleId,
        r.ruleVersion,
        r.basePrice,
        r.unitPrice,
        r.quantity,
    ]);
    return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

@Injectable()
export class PriceDecisionTraceService {
    constructor(
        private connection: TransactionalConnection,
        private orderService: OrderService,
        private orderDiscounts: OrderDiscountService,
        private lineDiscounts: LineDiscountService,
    ) {}

    // Under the order lock, from the rows as they are now; a repeat of the same decision inserts nothing.
    capture(ctx: RequestContext, orderId: ID): Promise<void> {
        return withAggregateLock(this.connection, ctx, `reserve-order:${orderId}`, async txCtx => {
            const order = await this.orderService.findOne(txCtx, orderId, LINE_DISCOUNT_RELATIONS);
            if (
                !order?.customFields.uuid ||
                (order.customFields as { isExternal?: boolean }).isExternal
            )
                return;
            const traces = await this.orderDiscounts.traceFor(txCtx, order);
            const manual = order.lines.some(isManualPrice)
                ? new Map((await this.lineDiscounts.forOrder(txCtx, order)).map(d => [d.lineId, d]))
                : new Map();
            const rows: Array<Omit<TraceRow, 'orderVersion'>> = [];
            for (const line of order.lines) {
                const id = String(line.id);
                const trace = traces.get(id);
                const edited = manual.get(id);
                if (isManualPrice(line) && edited) {
                    rows.push(manualRow(order, line, edited));
                } else if (trace) {
                    rows.push(pricedRow(order, line, trace));
                }
            }
            if (rows.length === 0) return;
            const orderVersion = versionOf(rows);
            await this.connection
                .getRepository(txCtx, PriceDecisionTrace)
                .createQueryBuilder()
                .insert()
                .values(rows.map(r => ({ ...r, orderVersion })))
                .orIgnore()
                .execute();
        });
    }

    forOrder(ctx: RequestContext, orderId: ID): Promise<PriceDecisionTrace[]> {
        return findBounded(
            this.connection.getRepository(ctx, PriceDecisionTrace),
            { where: { orderId: Number(orderId) }, order: { id: 'ASC' } },
            KEYSET_CEILING,
        );
    }
}

function manualRow(
    order: Order,
    line: Order['lines'][number],
    edited: { reference: number; effective: number; percent: number | null },
): Omit<TraceRow, 'orderVersion'> {
    return {
        uuid: randomUUID(),
        orderId: Number(order.id),
        orderUuid: order.customFields.uuid as string,
        orderLineId: Number(line.id),
        kind: 'manual',
        ruleId: line.customFields.manualPriceSetterErpId ?? null,
        ruleVersion: null,
        priceTypeCode: null,
        basePrice: edited.reference,
        percent: edited.percent,
        unitPrice: edited.effective,
        quantity: line.quantity,
        unitAmount: edited.reference - edited.effective,
        candidates: [],
        candidatesTruncated: false,
    };
}
