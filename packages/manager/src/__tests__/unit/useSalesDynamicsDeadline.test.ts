// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';

const api = vi.hoisted(() => ({ fetchSalesDynamics: vi.fn() }));
vi.mock('../../api/salesDynamics', () => api);

import { SALES_DYNAMICS_WAIT_MS, useSalesDynamics } from '../../composables/useSalesDynamics';

const Probe = defineComponent({
    setup() {
        return useSalesDynamics('own', ref(''), ref([]));
    },
    template: '<div />',
});

describe('useSalesDynamics deadline', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('ends the loading state with the failed notice when analytics never answers', async () => {
        api.fetchSalesDynamics.mockReturnValue(new Promise(() => undefined));
        const vm = mount(Probe).vm as unknown as { loading: boolean; failed: boolean };
        expect(vm.loading).toBe(true);
        await vi.advanceTimersByTimeAsync(SALES_DYNAMICS_WAIT_MS + 1);
        await flushPromises();
        expect(vm.loading).toBe(false);
        expect(vm.failed).toBe(true);
    });

    it('keeps the card when the answer is in time', async () => {
        api.fetchSalesDynamics.mockResolvedValue({ state: 'OK' });
        const vm = mount(Probe).vm as unknown as { loading: boolean; failed: boolean };
        await flushPromises();
        expect(vm.failed).toBe(false);
        expect(vm.loading).toBe(false);
    });
});
