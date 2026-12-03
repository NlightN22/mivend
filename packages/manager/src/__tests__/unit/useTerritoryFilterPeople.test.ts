import { describe, expect, it, vi } from 'vitest';

const adminApi = vi.fn();
vi.mock('../../api/client', () => ({ adminApi: (...args: unknown[]) => adminApi(...args) }));

import {
    useTerritoryAssigneeFilterOptions,
    useTerritoryHeadFilterOptions,
} from '../../composables/useTerritoryFilterPeople';

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

describe('territory filter people', () => {
    it('turns one server read into separate head and assignee options', async () => {
        adminApi.mockResolvedValue({
            territoryFilterPeople: {
                heads: [{ id: '7', name: 'Anna' }],
                assignees: [{ id: '8', name: 'Boris' }],
            },
        });
        const heads = useTerritoryHeadFilterOptions();
        const assignees = useTerritoryAssigneeFilterOptions();
        await flush();
        expect(heads.value).toEqual([{ value: '7', label: 'Anna' }]);
        expect(assignees.value).toEqual([{ value: '8', label: 'Boris' }]);
        expect(adminApi).toHaveBeenCalledTimes(1);
    });
});
