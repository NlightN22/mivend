// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { mount, RouterLinkStub } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import LimitUpperLevels from '../../components/contracts/limit/LimitUpperLevels.vue';

const partner = {
    blockedBy: null as string | null,
    partnerId: '5' as string | null,
    requiredAmount: '2400.00' as string | null,
    requiredTermDays: 70 as number | null,
    openRequestNumber: null as string | null,
};

function render(upper: object, mainState = 'addable'): ReturnType<typeof mount> {
    setLocale('en');
    return mount(LimitUpperLevels, {
        props: {
            upper: { mainContract: null, daysBlock: null, partner: null, ...upper },
            currency: 'USD',
            mainState: mainState as 'addable',
            mainTitle: 'Main',
        },
        global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
    });
}

describe('LimitUpperLevels', () => {
    it('offers to add the main contract with the needed days', async () => {
        const wrapper = render({ mainContract: { contractId: '1', requiredDebtDays: 70 } });
        await wrapper.get('[data-testid=limit-raise-main]').trigger('click');
        expect(wrapper.emitted('raiseMain')).toEqual([['1', 70]]);
    });

    it('links the partner request prefilled when the caller may file it', () => {
        const wrapper = render({ partner });
        expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
            path: '/partners/5',
            query: { tab: 'finance', creditAmount: '2400', creditDays: '70' },
        });
        expect(wrapper.text()).toContain('70 days');
    });

    it('says who can instead of linking when the caller may not', () => {
        const wrapper = render({
            partner: {
                ...partner,
                blockedBy: 'OUT_OF_SCOPE',
                partnerId: null,
                requiredAmount: null,
                requiredTermDays: null,
            },
        });
        expect(wrapper.find('[data-testid=limit-partner-link]').exists()).toBe(false);
        expect(wrapper.get('[data-testid=limit-partner-blocked]').text()).toContain(
            'general director',
        );
    });
});
