import type { Finding } from '@mivend/plugin-checks';

import type { OrderCheckSubject } from './order-check-subject';

export const ORDER_WAREHOUSE_STOCK = 'order.warehouse-stock';

// `obtainable`: per line, what the order already holds plus the best free location; a line not listed is unknown.
export function evaluateWarehouseStock(
    subject: OrderCheckSubject,
    obtainable: Map<string, number>,
): Finding[] {
    return subject.lines.flatMap(line => {
        const available = obtainable.get(line.lineId);
        if (available === undefined || available >= line.quantity) return [];
        return [
            {
                severity: 'warning' as const,
                lineRef: line.lineId,
                messageKey: 'order.warehouse-stock.short',
                facts: {
                    reason: 'warehouse-stock-short',
                    sku: line.sku,
                    needed: line.quantity,
                    available,
                },
            },
        ];
    });
}
