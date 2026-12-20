import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ adminApi }));

import { fetchReportingGaps } from '../../api/partnerDefects';

describe('fetchReportingGaps', () => {
    beforeEach(() => {
        adminApi.mockReset();
        adminApi.mockResolvedValue({ reportingHierarchyGaps: { items: [], totalItems: 0 } });
    });

    it('sends the name condition as the server search, with the page', async () => {
        await fetchReportingGaps({ name: { contains: 'iva' } }, 20, 40);
        expect(adminApi).toHaveBeenCalledWith(expect.anything(), {
            search: 'iva',
            take: 20,
            skip: 40,
        });
    });

    it('searches nothing without a condition and keeps a failure visible', async () => {
        await fetchReportingGaps({}, 0, 0);
        expect(adminApi).toHaveBeenCalledWith(expect.anything(), {
            search: null,
            take: 0,
            skip: 0,
        });
        adminApi.mockRejectedValue(new Error('down'));
        await expect(fetchReportingGaps({}, 20, 0)).rejects.toThrow('down');
    });
});
