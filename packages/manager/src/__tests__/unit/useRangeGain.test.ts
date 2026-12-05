import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { useRangeGain } from '../../composables/useRangeGain';

const api = vi.hoisted(() => ({ fetchRangeGain: vi.fn(), applyRangeGain: vi.fn() }));
vi.mock('../../api/territoryRangeGain', () => ({ ...api, canApplyRangeGain: () => true }));

const gain = (confirmation: string) => ({
    effectiveDate: '2027-01-01',
    confirmation,
    items: [],
    totalItems: 40,
});
const settle = async (): Promise<void> => {
    await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

beforeEach(() => {
    api.fetchRangeGain.mockReset();
    api.applyRangeGain.mockReset();
});

describe('useRangeGain', () => {
    it('confirms the set of the first load, and the reloaded one only after a refusal', async () => {
        api.fetchRangeGain.mockResolvedValueOnce(gain('first')).mockResolvedValue(gain('later'));
        api.applyRangeGain.mockRejectedValueOnce(new Error('changed'));
        const scope = effectScope();
        const state = scope.run(() => useRangeGain('7'))!;
        await settle();
        state.list.page.value = 2;
        await settle();
        expect(await state.apply()).toBe(false);
        expect(api.applyRangeGain.mock.calls[0][1].confirmation).toBe('first');
        await settle();
        api.applyRangeGain.mockResolvedValueOnce(undefined);
        expect(await state.apply()).toBe(true);
        expect(api.applyRangeGain.mock.calls[1][1].confirmation).toBe('later');
        scope.stop();
    });
});
