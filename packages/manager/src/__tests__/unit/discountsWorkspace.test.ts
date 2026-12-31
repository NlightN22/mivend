// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MvFilterChips, type FilterChip } from '@mivend/ui-kit';
import { shallowMount } from '@vue/test-utils';
import { i18n } from '../../i18n';
import DiscountsWorkspace from '../../components/discounts/DiscountsWorkspace.vue';
import DiscountsList from '../../components/discounts/DiscountsList.vue';

const push = vi.hoisted(() => vi.fn());
const allowed = vi.hoisted(() => ({ value: true }));
vi.mock('../../composables/usePermissionGate', () => ({
    usePermissionGate: () => ({
        allowed: {
            get value() {
                return allowed.value;
            },
        },
        reason: { value: 'Needs the right to see counterparties' },
    }),
}));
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

describe('the flat discounts chip', () => {
    const chips = (props: { counterpartyId?: string } = {}): FilterChip[] =>
        shallowMount(DiscountsWorkspace, { props, global: { plugins: [i18n] } })
            .getComponent(MvFilterChips)
            .props('chips');

    it('is disabled with the missing right named when the client-names right is absent', () => {
        allowed.value = false;
        const wrapper = shallowMount(DiscountsWorkspace, { global: { plugins: [i18n] } });
        expect(wrapper.find('[data-testid="flat-reason"]').exists()).toBe(true);
        const flat = chips().find(c => c.key === 'flat');
        expect(flat).toMatchObject({
            disabled: true,
            reason: 'Needs the right to see counterparties',
        });
    });

    it('is enabled for a holder and absent inside a customer card', () => {
        allowed.value = true;
        expect(chips().find(c => c.key === 'flat')?.disabled).toBe(false);
        expect(chips({ counterpartyId: '7' }).some(c => c.key === 'flat')).toBe(false);
    });
});
