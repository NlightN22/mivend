import { describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
    adminApi: vi.fn(async () => ({
        counterpartyManagerOptions: [
            { erpId: 'm1', name: 'Alpha' },
            { erpId: 'm2', name: 'Beta' },
        ],
    })),
}));

import { fetchCounterpartyManagerOptions } from '../../api/counterpartyManagers';

describe('fetchCounterpartyManagerOptions', () => {
    it('offers the managers by ERP id with their display names', async () => {
        expect(await fetchCounterpartyManagerOptions()).toEqual([
            { value: 'm1', label: 'Alpha' },
            { value: 'm2', label: 'Beta' },
        ]);
    });
});
