import { describe, expect, it } from 'vitest';

import { withSecuredNote } from '../../utils/securedLineNotes';
import type { OrderLineRow } from '../../utils/orderLineRows';

const row = (reserved: number, reserveShort = false): OrderLineRow =>
    ({ line: { id: '5' }, reserved, reserveShort }) as unknown as OrderLineRow;
const secured = (quantity: number) => [
    { orderLineId: '5', orderedQuantity: 30, securedQuantity: quantity },
];
const none = { reserve: [], available: [] };

describe('secured shortage on a manager order line (#514)', () => {
    it('marks Reserve for a reserved line and Available for one without reservation', () => {
        expect(withSecuredNote(none, row(10), secured(10)).reserve).toHaveLength(1);
        const free = withSecuredNote(none, row(0), secured(10));
        expect(free.available.map(n => n.tone)).toEqual(['warning']);
        expect(free.reserve).toHaveLength(0);
    });

    it('adds nothing for a full line or one already marked as partly reserved', () => {
        expect(withSecuredNote(none, row(30), secured(30))).toBe(none);
        expect(withSecuredNote(none, row(10, true), secured(10))).toBe(none);
    });
});
