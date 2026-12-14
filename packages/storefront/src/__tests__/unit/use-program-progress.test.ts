import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProgramProgress } from '../../pages/bonuses/useProgramProgress';

const shopApi = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ shopApi }));
vi.mock('../../api/generated/graphql', () => ({ RebateProgramsForMeDocument: 'programs' }));

beforeEach(() => {
    shopApi.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('useProgramProgress', () => {
    it('keeps the programs as the server gives them, unknown progress stays null', async () => {
        shopApi.mockResolvedValue({ rebateProgramsForMe: [{ uuid: 'p1', progress: null }] });
        const { programs, failed, load } = useProgramProgress();
        await load();
        expect(programs.value).toEqual([{ uuid: 'p1', progress: null }]);
        expect(failed.value).toBe(false);
    });

    it('reports a failed load instead of an empty list', async () => {
        shopApi.mockRejectedValue(new Error('down'));
        const { failed, loading, load } = useProgramProgress();
        await load();
        expect(failed.value).toBe(true);
        expect(loading.value).toBe(false);
    });
});
