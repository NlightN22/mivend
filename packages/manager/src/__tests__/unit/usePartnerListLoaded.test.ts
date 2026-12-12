// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { usePartnerSites } from '../../composables/usePartnerSites';
import { usePartnerCounterparties } from '../../composables/usePartnerCounterparties';
import { fetchPartnerSites } from '../../api/partnerSites';
import { fetchPartnerCounterparties } from '../../api/partners';

vi.mock('../../api/partnerSites', () => ({
    fetchPartnerSites: vi.fn(),
    linkPartnerSite: vi.fn(),
    unlinkPartnerSite: vi.fn(),
}));
vi.mock('../../api/partners', () => ({
    fetchPartnerCounterparties: vi.fn(),
    linkPartnerCounterparty: vi.fn(),
    unlinkPartnerCounterparty: vi.fn(),
    partnerErrorKey: () => 'x',
}));

const cases = [
    ['sites', usePartnerSites, fetchPartnerSites],
    ['counterparties', usePartnerCounterparties, fetchPartnerCounterparties],
] as const;

describe.each(cases)('the %s list count', (_name, use, fetcher) => {
    afterEach(() => vi.resetAllMocks());

    function setup(): ReturnType<typeof use> {
        let state!: ReturnType<typeof use>;
        mount(
            defineComponent({
                setup() {
                    state = use(ref('p-1'));
                    return () => null;
                },
            }),
        );
        return state;
    }

    it('is not loaded while the first fetch is pending, and is after it', async () => {
        let done!: (v: unknown) => void;
        vi.mocked(fetcher).mockReturnValue(new Promise(r => (done = r)) as never);
        const state = setup();
        expect(state.loaded.value).toBe(false);
        done({ items: [], totalItems: 7 });
        await flushPromises();
        expect(state.loaded.value).toBe(true);
        expect(state.totalItems.value).toBe(7);
    });

    it('stays not loaded when the first fetch fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        vi.mocked(fetcher).mockRejectedValue(new Error('down'));
        const state = setup();
        await flushPromises();
        expect(state.loaded.value).toBe(false);
        expect(state.error.value).not.toBe('');
    });
});
