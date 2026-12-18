// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { usePartnerCounterpartyOptions } from '../../composables/usePartnerCounterpartyOptions';

const fetchPartnerCounterparties = vi.fn(async (..._: unknown[]) => ({
    items: [{ counterpartyId: '5', name: 'Alpha' }],
}));
vi.mock('../../api/partners', () => ({
    fetchPartnerCounterparties: (...args: unknown[]) => fetchPartnerCounterparties(...args),
}));

afterEach(() => vi.useRealTimers());

describe('partner counterparty options', () => {
    it('lists the counterparties of a partner that is fixed from the start', async () => {
        vi.useFakeTimers();
        let options: { value: string }[] = [];
        const wrapper = mount(
            defineComponent({
                setup() {
                    const state = usePartnerCounterpartyOptions(
                        () => [],
                        () => '7',
                    );
                    return () => {
                        options = state.customerOptions.value;
                        return null;
                    };
                },
            }),
        );
        await vi.runAllTimersAsync();
        await flushPromises();
        expect(fetchPartnerCounterparties).toHaveBeenCalledWith('7', 100, 0, undefined);
        expect(options.map(o => o.value)).toEqual(['5']);
        wrapper.unmount();
    });
});
