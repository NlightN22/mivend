import { tr } from './lazyLabels';
import type { OrderDetailLine, PriceAdjustmentRequestSummary } from '../api/orderDetail';
import type { OrderLineAvailability } from '../api/orderLineEdit';
import type { OrderReservation } from '../api/reservation';
import { findingsByLine, type OrderCheckFinding } from './orderCheckMessages';
import {
    isBelowFloor,
    lineCheckView,
    lineReservedQuantity,
    type LineCheckView,
} from './orderLineChecks';

export interface AdjustmentInfo {
    label: string;
    variant: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
    approvalRequestId: string | null;
}

export interface OrderLineRow {
    line: OrderDetailLine;
    findings: OrderCheckFinding[];
    view: LineCheckView;
    reserved: number;
    reserveShort: boolean;
    belowFloor: boolean;
    discountPercent: number | null;
    adjustment: AdjustmentInfo | null;
}

export function discountPercent(listPrice: number, discountedPrice: number): number | null {
    if (listPrice <= 0 || discountedPrice >= listPrice) return null;
    return Math.round(((listPrice - discountedPrice) / listPrice) * 1000) / 10;
}

function adjustmentsByLine(
    lines: OrderDetailLine[],
    requests: PriceAdjustmentRequestSummary[],
): Map<string, AdjustmentInfo> {
    const map = new Map<string, AdjustmentInfo>();
    for (const request of requests) {
        let lineId: string | undefined;
        try {
            lineId = (JSON.parse(request.payload) as { orderLineId?: string }).orderLineId;
        } catch {
            continue;
        }
        if (!lineId) continue;
        if (request.status === 'pending') {
            map.set(lineId, {
                label: tr('orderLines.adjustment.pending'),
                variant: 'warning',
                approvalRequestId: request.id,
            });
        } else if (request.status === 'approved' && !map.has(lineId)) {
            map.set(lineId, {
                label: tr('orderLines.adjustment.approved'),
                variant: 'success',
                approvalRequestId: request.id,
            });
        }
    }
    for (const line of lines) {
        if (!map.has(line.id) && line.customFields.manualUnitPrice !== null) {
            map.set(line.id, {
                label: tr('orderLines.adjustment.selfService'),
                variant: 'info',
                approvalRequestId: null,
            });
        }
    }
    return map;
}

export interface LineRowInputs {
    lines: OrderDetailLine[];
    findings: OrderCheckFinding[];
    availability: Map<string, OrderLineAvailability>;
    reservations: OrderReservation[];
    // The order is reserved even when no row exists: an order that got no stock at all.
    orderReserved?: boolean;
    requests: PriceAdjustmentRequestSummary[];
    // The server's discount percent from the base price, per line.
    lineDiscount?: (line: OrderDetailLine) => { percent: number | null } | null;
}

// The Discount column's percent: the server's (from the base price) when known, else from the line's own prices.
export function linePercent(
    line: OrderDetailLine,
    server: { percent: number | null } | null,
): number | null {
    if (!server) return discountPercent(line.unitPriceWithTax, line.discountedUnitPriceWithTax);
    return server.percent && server.percent > 0 ? server.percent : null;
}

export function buildLineRows(input: LineRowInputs): OrderLineRow[] {
    const byLine = findingsByLine(input.findings);
    const adjustments = adjustmentsByLine(input.lines, input.requests);
    const reservationActive =
        input.orderReserved === true || input.reservations.some(r => r.status === 'active');
    return input.lines.map(line => {
        const findings = byLine.get(line.id) ?? [];
        const view = lineCheckView(
            line.quantity,
            input.availability.get(line.id)?.available,
            findings,
        );
        const reserved = lineReservedQuantity(input.reservations, line.id);
        const part = {
            view,
            belowFloor: isBelowFloor(findings),
            reserveShort: reservationActive && reserved < view.needed,
        };
        return {
            line,
            findings,
            reserved,
            adjustment: adjustments.get(line.id) ?? null,
            discountPercent: linePercent(line, input.lineDiscount?.(line) ?? null),
            ...part,
        };
    });
}
