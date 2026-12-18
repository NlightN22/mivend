import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { flushPromises } from '@vue/test-utils';

const fetchItems = vi.fn();
vi.mock('../../api/externalApprovalList', () => ({
    fetchOrderApprovalItems: (id: string) => fetchItems(id),
}));

import { useOrderApprovalRequests } from '../../composables/useOrderApprovalRequests';

function setup(orderId = ref('1')) {
    const api = effectScope().run(() =>
        useOrderApprovalRequests(
            () => orderId.value,
            () => null,
            () => [],
            () => new Map(),
        ),
    )!;
    return { api, orderId };
}

describe('useOrderApprovalRequests', () => {
    beforeEach(() => {
        fetchItems.mockReset();
    });

    it('reports a failed load and clears the report on a successful retry', async () => {
        fetchItems.mockRejectedValueOnce(new Error('boom'));
        const { api } = setup();
        await flushPromises();
        expect(api.failed.value).toBe(true);

        fetchItems.mockResolvedValueOnce([{ id: 'a' }]);
        await api.reload();
        expect(api.failed.value).toBe(false);
        expect(api.items.value).toEqual([{ id: 'a' }]);
    });

    it("never keeps one order's requests on another order when the load fails", async () => {
        fetchItems.mockResolvedValueOnce([{ id: 'a' }]);
        const { api, orderId } = setup();
        await flushPromises();

        fetchItems.mockRejectedValueOnce(new Error('boom'));
        orderId.value = '2';
        await flushPromises();
        expect(api.items.value).toEqual([]);
        expect(api.failed.value).toBe(true);
    });
});
