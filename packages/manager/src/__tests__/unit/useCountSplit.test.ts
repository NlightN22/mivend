import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('../../api/salesPlanCountSplit', () => ({ fetchCountSplit: api.fetch }));

import { useCountSplit } from '../../composables/useCountSplit';

const flush = async (): Promise<void> => {
    await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};

let target = reactive({
    planId: '1',
    lineId: '7',
    kpiCode: 'act',
    month: '2026-11' as string | null,
});

beforeEach(() => {
    api.fetch.mockReset();
    target = reactive({ planId: '1', lineId: '7', kpiCode: 'act', month: '2026-11' });
});

describe('count split', () => {
    it('asks nothing until a dimension is chosen, then asks for the line and the month', async () => {
        api.fetch.mockResolvedValue({ unavailableReason: null, rows: [] });
        const split = useCountSplit(() => target);
        await flush();
        expect(api.fetch).not.toHaveBeenCalled();
        split.by.value = 'brand';
        await flush();
        expect(api.fetch).toHaveBeenCalledWith({
            planId: '1',
            lineId: '7',
            kpiCode: 'act',
            month: '2026-11',
            by: 'brand',
        });
        expect(split.result.value).toEqual({ unavailableReason: null, rows: [] });
    });

    it('keeps the server reason and drops the old rows when the choice is cleared', async () => {
        api.fetch.mockResolvedValue({ unavailableReason: 'analytics unavailable', rows: [] });
        const split = useCountSplit(() => target);
        split.by.value = 'manager';
        await flush();
        expect(split.result.value?.unavailableReason).toBe('analytics unavailable');
        split.by.value = null;
        await flush();
        expect(split.result.value).toBeNull();
        expect(api.fetch).toHaveBeenCalledTimes(1);
    });

    it('marks a failed read and never shows rows then', async () => {
        api.fetch.mockRejectedValue(new Error('boom'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const split = useCountSplit(() => target);
        split.by.value = 'productCategory';
        await flush();
        expect(split.failed.value).toBe(true);
        expect(split.result.value).toBeNull();
    });

    it('asks again for another line or month', async () => {
        api.fetch.mockResolvedValue({ unavailableReason: null, rows: [] });
        const split = useCountSplit(() => target);
        split.by.value = 'brand';
        await flush();
        target.month = '2026-12';
        await flush();
        target.lineId = '8';
        await flush();
        expect(api.fetch.mock.calls.map(c => [c[0].lineId, c[0].month])).toEqual([
            ['7', '2026-11'],
            ['7', '2026-12'],
            ['8', '2026-12'],
        ]);
    });
});
