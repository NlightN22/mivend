import { afterEach, describe, expect, it, vi } from 'vitest';
import { conditionsToQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { fetchTeamDirectoryPage, DEFAULT_TEAM_FILTERS } from '../../api/team';
import { adminApi } from '../../api/client';

vi.mock('../../api/client', () => ({ adminApi: vi.fn() }));
vi.mock('../../api/settings', () => ({ fetchRoles: vi.fn() }));
vi.mock('../../api/orders', () => ({ fetchBranchOptions: vi.fn() }));

afterEach(() => vi.clearAllMocks());

describe('team directory filters', () => {
    it('maps picker conditions to server lists, Not specified to the empty member, the chip to statuses', async () => {
        vi.mocked(adminApi).mockResolvedValue({ teamDirectory: { items: [], totalItems: 0 } });
        const conditions = conditionsToQuery([
            { columnKey: 'department', operator: 'in', value: ['d1', '<not-specified>'] },
            { columnKey: 'branch', operator: 'notIn', value: ['b1'] },
            { columnKey: 'roles', operator: 'in', value: ['manager'] },
        ]);
        await fetchTeamDirectoryPage(
            { ...DEFAULT_TEAM_FILTERS, status: 'active', conditions },
            1,
            20,
        );
        const options = (vi.mocked(adminApi).mock.calls[0][1] as { options: { filter: object } })
            .options;
        expect(options.filter).toEqual({
            departmentIds: ['d1', ''],
            excludeDepartmentIds: undefined,
            branchIds: undefined,
            excludeBranchIds: ['b1'],
            roleCodes: ['manager'],
            excludeRoleCodes: undefined,
            statuses: ['active'],
        });
    });
});
