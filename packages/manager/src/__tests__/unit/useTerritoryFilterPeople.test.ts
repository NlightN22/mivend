import { describe, expect, it, vi } from 'vitest';

vi.mock('vue', async importOriginal => ({
    ...(await importOriginal<typeof import('vue')>()),
    onMounted: (fn: () => void) => fn(),
}));
const adminApi = vi.fn();
vi.mock('../../api/client', () => ({ adminApi: (...args: unknown[]) => adminApi(...args) }));

import { useTerritoryFilterPeople } from '../../composables/useTerritoryFilterPeople';

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('useTerritoryFilterPeople', () => {
    it('turns the server people into separate head and assignee options', async () => {
        adminApi.mockResolvedValue({
            territoryFilterPeople: {
                heads: [{ id: '7', name: 'Anna' }],
                assignees: [{ id: '8', name: 'Boris' }],
            },
        });
        const people = useTerritoryFilterPeople();
        await flush();
        expect(people.value).toEqual({
            heads: [{ value: '7', label: 'Anna' }],
            assignees: [{ value: '8', label: 'Boris' }],
        });
    });
});
