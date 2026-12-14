// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import { i18n } from '../../i18n';
import DiscountsWorkspace from '../../components/discounts/DiscountsWorkspace.vue';
import DiscountsList from '../../components/discounts/DiscountsList.vue';

const push = vi.hoisted(() => vi.fn());
vi.mock('vue-router', async importOriginal => ({
    ...(await importOriginal<typeof import('vue-router')>()),
    useRoute: () => ({ query: { source: 'requests', 'discounts.source': 'requests' } }),
    useRouter: () => ({ push, replace: vi.fn() }),
}));

function requests(props: { counterpartyId?: string; urlPrefix?: string } = {}) {
    return shallowMount(DiscountsWorkspace, {
        props,
        global: { plugins: [i18n] },
    }).getComponent(DiscountsList);
}

describe('requesting special terms from the discounts workspace', () => {
    beforeEach(() => push.mockReset());

    it('opens the new page, naming the customer only inside a customer card', () => {
        requests().vm.$emit('new');
        requests({ counterpartyId: '7', urlPrefix: 'discounts.' }).vm.$emit('new');
        expect(push.mock.calls).toEqual([
            [{ name: 'special-terms-new', query: {} }],
            [{ name: 'special-terms-new', query: { counterparty: '7' } }],
        ]);
    });

    it('renews by the registry entry id of the row', () => {
        requests({ counterpartyId: '7', urlPrefix: 'discounts.' }).vm.$emit('renew', { id: '42' });
        expect(push).toHaveBeenCalledWith({ name: 'special-terms-new', query: { renew: '42' } });
    });
});
