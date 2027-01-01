import { describe, expect, it } from 'vitest';

import { shapeFrequency } from '../../order-frequency/order-frequency-shape';
import { toFrequencyRows } from '../../order-frequency/order-frequency.client';
import type { OrderFrequencyWireRow } from '../../order-frequency/order-frequency.types';

const wire = (over: Partial<OrderFrequencyWireRow>): OrderFrequencyWireRow => ({
    dimensionId: 'c1',
    currency: '643',
    orderCount: '3',
    ordersWithoutAmount: '0',
    amount: '300.00',
    averageCheck: '100.00',
    medianIntervalDays: '7.00',
    intervalCount: '2',
    ...over,
});
const toCode = (c: string): string => ({ '643': 'RUB', '978': 'EUR' })[c] ?? c;
const names = new Map([['c1', { id: '1', name: 'One' }]]);

describe('order frequency mapping', () => {
    it('maps counts to numbers and empty figures to null, never zero', () => {
        const [row] = toFrequencyRows([
            wire({ medianIntervalDays: '', intervalCount: '0', averageCheck: '' }),
        ]);
        expect(row).toMatchObject({ orderCount: 3, medianIntervalDays: null, averageCheck: null });
        expect(row.intervalCount).toBe(0);
    });

    it('keeps each currency its own figure and does not sum amounts', () => {
        const rows = toFrequencyRows([
            wire({}),
            wire({ currency: '978', orderCount: '1', amount: '50.00', averageCheck: '50.00' }),
        ]);
        const shape = shapeFrequency(rows, 20, names, toCode);
        expect(shape.customers).toHaveLength(1);
        expect(shape.customers[0].orderCount).toBe(4);
        expect(shape.customers[0].currencies.map(c => [c.currency, c.amount])).toEqual([
            ['RUB', '300.00'],
            ['EUR', '50.00'],
        ]);
    });

    it('leaves the median empty for one ordering day', () => {
        const rows = toFrequencyRows([wire({ medianIntervalDays: '', intervalCount: '0' })]);
        expect(shapeFrequency(rows, 20, names, toCode).customers[0].medianIntervalDays).toBeNull();
    });

    it('cuts to the limit by orders and flags it; leaves an unseen customer unnamed', () => {
        const rows = toFrequencyRows([
            wire({ dimensionId: 'c1', orderCount: '2' }),
            wire({ dimensionId: 'c9', orderCount: '5' }),
            wire({ dimensionId: 'c2', orderCount: '1' }),
        ]);
        const shape = shapeFrequency(rows, 2, names, toCode);
        expect(shape.cut).toBe(true);
        expect(shape.customers.map(c => c.name)).toEqual([null, 'One']);
        expect(shape.customers[0].counterpartyId).toBeNull();
        expect(shapeFrequency(rows, 3, names, toCode).cut).toBe(false);
    });
});
