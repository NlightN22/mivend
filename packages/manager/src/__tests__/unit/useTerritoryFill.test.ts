import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

const adminApi = vi.fn();
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: (...args: unknown[]) => adminApi(...args),
}));

import { AdminApiError, ApiNetworkError } from '../../api/client';
import { useTerritoryFill } from '../../composables/useTerritoryFill';

const preview = (addableCount: number): object => ({
    previewTerritoryFill: {
        totalMatching: addableCount,
        addableCount,
        takenCount: 0,
        fillCeiling: 1000,
        items: [],
    },
});

describe('useTerritoryFill', () => {
    beforeEach(() => {
        adminApi.mockReset();
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    });

    it('does not send a confirm for a set over the ceiling', async () => {
        adminApi.mockResolvedValue(preview(1001));
        const fill = useTerritoryFill(ref('1'));
        await fill.runPreview();
        expect(fill.overCeiling.value).toBe(true);
        expect(await fill.confirm()).toBe(false);
        expect(adminApi).toHaveBeenCalledTimes(1);
    });

    it('sends the confirm once, with a long timeout', async () => {
        adminApi
            .mockResolvedValueOnce(preview(786))
            .mockResolvedValue({ fillTerritoryFromFilters: 786 });
        const fill = useTerritoryFill(ref('1'));
        await fill.runPreview();
        expect(await fill.confirm()).toBe(true);
        expect(adminApi.mock.calls[1][1]).toMatchObject({ expectedCount: 786 });
        expect(adminApi.mock.calls[1][2]).toEqual({ single: { timeoutMs: 120_000 } });
    });

    it.each([
        [new AdminApiError('x', { code: 'TERRITORY_FILL_SET_CHANGED' }), 'errors.fillSetChanged'],
        [new AdminApiError('x', { code: 'INTERNAL_SERVER_ERROR' }), 'fill.confirmFailed'],
        [new ApiNetworkError('timeout'), 'fill.confirmNoAnswer'],
    ])('names the reason of a failed confirm: %s', async (error, key) => {
        adminApi.mockResolvedValueOnce(preview(2)).mockRejectedValue(error);
        const fill = useTerritoryFill(ref('1'));
        await fill.runPreview();
        expect(await fill.confirm()).toBe(false);
        expect(fill.failed.value).toEqual({ at: 'confirm', key: `territories.${key}` });
    });
});
