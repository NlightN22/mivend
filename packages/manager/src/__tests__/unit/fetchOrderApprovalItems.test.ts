import { describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
    adminApi: () => Promise.reject(new Error('unavailable')),
}));

import { fetchOrderApprovalItems } from '../../api/externalApprovalList';

describe('fetchOrderApprovalItems', () => {
    // An empty list would read as "nothing is waiting" on the order page.
    it('passes a failed load on instead of answering with an empty list', async () => {
        await expect(fetchOrderApprovalItems('1')).rejects.toThrow('unavailable');
    });
});
