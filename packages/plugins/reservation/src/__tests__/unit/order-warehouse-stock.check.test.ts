import { describe, expect, it } from 'vitest';

import type { OrderCheckSubject } from '../../order-check-subject';
import { evaluateWarehouseStock } from '../../order-warehouse-stock.check';

const subject = {
    lines: [
        { lineId: 'short', sku: 'A', quantity: 5 },
        { lineId: 'enough', sku: 'B', quantity: 5 },
        { lineId: 'unknown', sku: 'C', quantity: 5 },
    ],
} as unknown as OrderCheckSubject;

describe('warehouse stock check', () => {
    it('warns only about a line the warehouses cannot cover and never about unknown data', () => {
        const findings = evaluateWarehouseStock(
            subject,
            new Map([
                ['short', 2],
                ['enough', 5],
            ]),
        );
        expect(findings.map(f => [f.lineRef, f.severity, f.facts])).toEqual([
            [
                'short',
                'warning',
                { reason: 'warehouse-stock-short', sku: 'A', needed: 5, available: 2 },
            ],
        ]);
    });
});
