import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { useRangeGain } from '../../composables/useRangeGain';

const api = vi.hoisted(() => ({ fetchRangeGain: vi.fn(), applyRangeGain: vi.fn() }));
vi.mock('../../api/territoryRangeGain', () => ({ ...api, canApplyRangeGain: () => true }));

const gain = (confirmation: string) => ({
    effectiveDate: '2027-01-01',
    confirmation,
    items: [{ id: `row-${confirmation}`, name: confirmation, code: null, brandName: null }],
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

const rowsOf = (state: ReturnType<typeof useRangeGain>): string[] =>
    state.list.items.value.map(item => item.id);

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
        expect(state.list.page.value).toBe(1);
        api.applyRangeGain.mockResolvedValueOnce(undefined);
        expect(await state.apply()).toBe(true);
        expect(api.applyRangeGain.mock.calls[1][1].confirmation).toBe('later');
        scope.stop();
    });

    it('shows the rows of the new set after a refusal on the first page, and confirms that set', async () => {
        api.fetchRangeGain.mockResolvedValueOnce(gain('first')).mockResolvedValue(gain('later'));
        api.applyRangeGain.mockRejectedValueOnce(new Error('changed'));
        const scope = effectScope();
        const state = scope.run(() => useRangeGain('7'))!;
        await settle();
        expect(rowsOf(state)).toEqual(['row-first']);
        expect(await state.apply()).toBe(false);
        await settle();
        expect(rowsOf(state)).toEqual(['row-later']);
        api.applyRangeGain.mockResolvedValueOnce(undefined);
        expect(await state.apply()).toBe(true);
        expect(api.applyRangeGain.mock.calls[1][1].confirmation).toBe('later');
        scope.stop();
    });

    it('confirms nothing while the rows of the new set are still loading', async () => {
        let release = (_: unknown): void => undefined;
        api.fetchRangeGain
            .mockResolvedValueOnce(gain('first'))
            .mockImplementationOnce(() => new Promise(resolve => (release = resolve)));
        api.applyRangeGain.mockRejectedValueOnce(new Error('changed'));
        const scope = effectScope();
        const state = scope.run(() => useRangeGain('7'))!;
        await settle();
        expect(await state.apply()).toBe(false);
        expect(await state.apply()).toBe(false);
        expect(api.applyRangeGain).toHaveBeenCalledTimes(1);
        release(gain('later'));
        await settle();
        expect(rowsOf(state)).toEqual(['row-later']);
        scope.stop();
    });
});
