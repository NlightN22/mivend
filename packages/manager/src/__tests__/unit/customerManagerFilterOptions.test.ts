import { describe, expect, it, vi } from 'vitest';

vi.mock('../../api/counterpartyPortalAccess', () => ({
    fetchManagerLookup: vi.fn(async () => ({
        erpUsers: [{ erpId: 'e2' }],
        administrators: [
            { erpId: 'e1', name: 'Alpha' },
            { erpId: null, name: 'No erp' },
        ],
    })),
    formatManagerName: (id: string) => `Beta ${id}`,
}));

import { useCustomerManagerFilterOptions } from '../../composables/useCustomerManagerFilterOptions';

describe('useCustomerManagerFilterOptions', () => {
    it('offers customer managers by ERP id, sorted by name, skipping administrators without one', async () => {
        const options = useCustomerManagerFilterOptions();
        await vi.waitFor(() => expect(options.value.length).toBe(2));
        expect(options.value).toEqual([
            { value: 'e1', label: 'Alpha' },
            { value: 'e2', label: 'Beta e2' },
        ]);
    });
});
