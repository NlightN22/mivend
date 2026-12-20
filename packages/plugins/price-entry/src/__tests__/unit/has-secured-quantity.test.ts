import { describe, expect, it } from 'vitest';
import type { Order } from '@vendure/core';

import { hasSecuredQuantity } from '../../qualifying-lines';

const order = (customFields: object, state = 'AddingItems'): Order =>
    ({ state, customFields }) as unknown as Order;

describe('which orders show a secured quantity (#514)', () => {
    it('shows it for a cart and a placed order not yet in the ERP', () => {
        expect(hasSecuredQuantity(order({}))).toBe(true);
        expect(hasSecuredQuantity(order({}, 'PaymentSettled'))).toBe(true);
    });

    it('hides it once the price is frozen or the order is gone', () => {
        expect(hasSecuredQuantity(order({ erpOrderId: 'e-1' }))).toBe(false);
        expect(hasSecuredQuantity(order({ isExternal: true }))).toBe(false);
        expect(hasSecuredQuantity(order({}, 'Cancelled'))).toBe(false);
    });
});
