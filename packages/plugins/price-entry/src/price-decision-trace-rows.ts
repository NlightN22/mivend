import { createHash, randomUUID } from 'node:crypto';
import { Order, OrderLine } from '@vendure/core';

import { effectiveUnitPrice, type LineDiscount } from './line-discount.service';
import type { PriceDecisionTrace } from './price-decision-trace.entity';
import type { OrderLineTrace } from './order-discount.service';
import './types';

export const MANUAL_PRICE_CODE = 'manual-price';

export type TraceRow = Omit<
    PriceDecisionTrace,
    'id' | 'createdAt' | 'updatedAt' | 'assignUuid' | 'confirmationNo' | 'orderHash'
>;

function base(
    order: Order,
    line: OrderLine,
): Pick<
    TraceRow,
    'uuid' | 'orderId' | 'orderUuid' | 'orderLineId' | 'quantity' | 'storedUnitPrice'
> {
    return {
        uuid: randomUUID(),
        orderId: Number(order.id),
        orderUuid: order.customFields.uuid as string,
        orderLineId: Number(line.id),
        quantity: line.quantity,
        storedUnitPrice: effectiveUnitPrice(line),
    };
}

export function pricedRow(order: Order, line: OrderLine, trace: OrderLineTrace): TraceRow {
    const { winner } = trace;
    return {
        ...base(order, line),
        kind: winner?.kind ?? 'none',
        ruleId: winner?.ruleId ?? null,
        ruleVersion: winner?.ruleVersion ?? null,
        setterErpId: null,
        priceTypeCode: trace.priceTypeCode,
        basePrice: trace.basePrice,
        percent: trace.percent,
        unitPrice: trace.customerPrice,
        unitAmount: trace.basePrice - trace.customerPrice,
        orderDiscountShare: trace.orderDiscountShare,
        candidates: trace.candidates,
        candidatesTruncated: trace.truncated,
    };
}

export function manualRow(order: Order, line: OrderLine, edited: LineDiscount): TraceRow {
    return {
        ...base(order, line),
        kind: 'manual',
        ruleId: MANUAL_PRICE_CODE,
        ruleVersion: null,
        setterErpId: line.customFields.manualPriceSetterErpId ?? null,
        priceTypeCode: null,
        basePrice: edited.reference,
        percent: edited.percent,
        unitPrice: edited.effective,
        unitAmount: edited.reference - edited.effective,
        orderDiscountShare: 0,
        candidates: [],
        candidatesTruncated: false,
    };
}

export function decisionHash(order: Order, rows: TraceRow[]): string {
    const lines = rows.map(r => [
        r.orderLineId,
        r.kind,
        r.ruleId,
        r.ruleVersion,
        r.basePrice,
        r.unitPrice,
        r.quantity,
    ]);
    const parts = [order.customerId, order.customFields.erpContractId ?? null, lines];
    return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
