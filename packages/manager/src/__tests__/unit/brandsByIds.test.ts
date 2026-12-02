import { describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() =>
    vi.fn(async (_doc: unknown, vars: { ids?: string[] }) => ({
        manufacturers: (vars.ids ?? []).map(id => ({ id, name: `Brand ${id}` })),
    })),
);
vi.mock('../../api/client', () => ({ adminApi }));

import { brandsByIds } from '../../api/territoryProduct';

describe('brandsByIds', () => {
    it('asks for no more than 50 ids per call and returns every name', async () => {
        const ids = Array.from({ length: 120 }, (_, i) => String(i + 1));
        const labels = await brandsByIds(ids);
        expect(adminApi).toHaveBeenCalledTimes(3);
        expect(adminApi.mock.calls.map(c => (c[1].ids ?? []).length)).toEqual([50, 50, 20]);
        expect(labels).toHaveLength(120);
        expect(labels[119]).toEqual({ id: '120', label: 'Brand 120' });
    });

    it('does not call the server for an empty list', async () => {
        adminApi.mockClear();
        expect(await brandsByIds([])).toEqual([]);
        expect(adminApi).not.toHaveBeenCalled();
    });
});
