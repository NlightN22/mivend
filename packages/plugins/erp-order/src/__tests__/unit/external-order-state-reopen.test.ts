import { describe, expect, it } from 'vitest';

import { planExternalStatus } from '../../external-order-state';
import type { PostingState } from '../../external-order-state';
import type { OrderStatusDictionary } from '../../order-status-dictionary';

const flags: Record<string, string[]> = {
    CANCELLED: ['cancelled'],
    SHIPPING: ['shipped'],
    DELIVERED: ['delivered'],
    NEW: [],
};
const dictionary = {
    codeWith: (flag: string) => (flag === 'cancelled' ? 'CANCELLED' : 'NEW'),
    has: (code: string | null, flag: string) => (code ? (flags[code] ?? []).includes(flag) : false),
    canAdvance: () => true,
} as unknown as OrderStatusDictionary;

const cancelled: PostingState = {
    erpStatus: 'CANCELLED',
    erpIsPosted: null,
    erpStatusBeforeUnposted: null,
};

describe('planExternalStatus after an ERP cancel', () => {
    it('reopens the order when a posted sale arrives as shipped or delivered', () => {
        expect(planExternalStatus(cancelled, 'DELIVERED', null, dictionary).status).toBe(
            'DELIVERED',
        );
        expect(planExternalStatus(cancelled, 'SHIPPING', true, dictionary)).toMatchObject({
            status: 'SHIPPING',
            facts: { erpIsPosted: true },
        });
    });

    it('stays cancelled for any other status', () => {
        expect(planExternalStatus(cancelled, 'NEW', null, dictionary).status).toBeNull();
    });

    it('stays cancelled while the order is not posted or marked for deletion', () => {
        expect(planExternalStatus(cancelled, 'DELIVERED', false, dictionary).status).toBeNull();
        const marked = { ...cancelled, erpMarkedForDeletion: true };
        expect(planExternalStatus(marked, 'DELIVERED', null, dictionary).status).not.toBe(
            'DELIVERED',
        );
    });

    it('does not reopen an order cancelled by an unposting through this path', () => {
        const unposted = { ...cancelled, erpIsPosted: false, erpStatusBeforeUnposted: 'SHIPPING' };
        expect(planExternalStatus(unposted, 'DELIVERED', null, dictionary).status).toBeNull();
    });
});
