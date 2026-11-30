// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';

const { fetchSalesChannels } = vi.hoisted(() => ({ fetchSalesChannels: vi.fn() }));
vi.mock('../../api/salesChannels', () => ({ fetchSalesChannels }));

import { useHasActiveChannel } from '../../composables/useHasActiveChannel';

async function run(): Promise<boolean | null> {
    let value: { value: boolean | null } | undefined;
    mount(
        defineComponent({
            setup() {
                value = useHasActiveChannel();
                return () => h('div');
            },
        }),
    );
    await flushPromises();
    await nextTick();
    return value?.value ?? null;
}

describe('useHasActiveChannel', () => {
    it('is false when the directory has no active channel', async () => {
        fetchSalesChannels.mockResolvedValueOnce([]);
        expect(await run()).toBe(false);
        expect(fetchSalesChannels).toHaveBeenCalledWith({ activeOnly: true });
    });

    it('is true when at least one active channel exists', async () => {
        fetchSalesChannels.mockResolvedValueOnce([{ id: '1' }]);
        expect(await run()).toBe(true);
    });

    it('stays unknown when the directory cannot be read, so no false notice shows', async () => {
        fetchSalesChannels.mockRejectedValueOnce(new Error('denied'));
        expect(await run()).toBeNull();
    });
});
