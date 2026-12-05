import { describe, expect, it } from 'vitest';

import { isReserveLeftToErp } from '../../order-cancellation.decision';
import { DIGEST_LINE_CEILING, digestMessage } from '../../reminders/reservation-digest-text';

const stage = { shipped: false, warehouseStarted: false, rejected: false };
const facts = {
    orderState: 'PaymentSettled',
    erpStatus: null,
    erpOrderId: null,
    latestFulfillmentState: null,
};

describe('isReserveLeftToErp', () => {
    it.each([
        ['a registered order', { erpOrderId: 'erp-1' }, true],
        ['an order in the warehouse', { erpStatus: { ...stage, warehouseStarted: true } }, true],
        ['a shipped order', { latestFulfillmentState: 'Shipped' }, true],
        [
            'an order the ERP rejected',
            { erpOrderId: 'erp-1', erpStatus: { ...stage, rejected: true } },
            false,
        ],
        ['an order the ERP never got', {}, false],
    ])('%s', (_name, patch, expected) => {
        expect(isReserveLeftToErp({ ...facts, ...patch })).toBe(expected);
    });
});

describe('digestMessage', () => {
    it('lists each order and end day once and counts what is cut', () => {
        expect(
            digestMessage([
                { orderCode: '1', day: '2026-12-08' },
                { orderCode: '1', day: '2026-12-08' },
            ]),
        ).toBe('1 2026-12-08');

        const many = Array.from({ length: DIGEST_LINE_CEILING + 2 }, (_, i) => ({
            orderCode: String(i),
            day: '2026-12-08',
        }));
        const lines = digestMessage(many).split('\n');
        expect(lines).toHaveLength(DIGEST_LINE_CEILING + 1);
        expect(lines.at(-1)).toBe('+2');
    });
});
