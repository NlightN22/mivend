// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const { fetchLimitContext } = vi.hoisted(() => ({ fetchLimitContext: vi.fn() }));
vi.mock('../../api/contractLimitContext', () => ({ fetchLimitContext }));

import { i18n } from '../../i18n';
import LimitClientPicture from '../../components/contracts/limit/LimitClientPicture.vue';
import LimitJustification from '../../components/contracts/limit/LimitJustification.vue';

const plugins = [i18n];

describe('LimitJustification', () => {
    it('fills an empty field with the template and appends it to a typed text', async () => {
        const wrapper = mount(LimitJustification, {
            props: {
                modelValue: '',
                'onUpdate:modelValue': (v: string) => wrapper.setProps({ modelValue: v }),
            },
            global: { plugins },
        });
        await wrapper.get('[data-testid="limit-template"]').trigger('click');
        const template = wrapper.props('modelValue') as string;
        expect(template).toBe(i18n.global.t('contracts.limit.template'));
        expect(template.split('\n\n')).toHaveLength(4);
        await wrapper.setProps({ modelValue: 'My own start' });
        await wrapper.get('[data-testid="limit-template"]').trigger('click');
        expect(wrapper.props('modelValue')).toBe(`My own start\n\n${template}`);
    });

    it('counts the characters, warns below the minimum and shows the example on demand', async () => {
        const wrapper = mount(LimitJustification, {
            props: { modelValue: 'short' },
            global: { plugins },
        });
        expect(wrapper.get('[data-testid="limit-count"]').text()).toContain('5');
        expect(wrapper.text()).toContain(
            i18n.global.t('contracts.limit.justificationShort', { min: 40 }),
        );
        expect(wrapper.find('[data-testid="limit-example"]').exists()).toBe(false);
        await wrapper.get('[data-testid="limit-example-toggle"]').trigger('click');
        expect(wrapper.get('[data-testid="limit-example"]').text()).toBe(
            i18n.global.t('contracts.limit.example'),
        );
    });
});

describe('LimitClientPicture', () => {
    it('shows a dash for a figure with no source, never zero', async () => {
        fetchLimitContext.mockResolvedValue({
            currency: 'RUB',
            currentDebt: 1000,
            overdueAmount: null,
            overdueCount: null,
            oldestOverdueDays: null,
            turnover12m: 5000,
            averageCheck: null,
            turnoverLast30Days: null,
            turnoverPrev30Days: null,
            openDeferredOrders: 0,
            currentLimit: null,
            limitUsedPercent: null,
        });
        const wrapper = mount(LimitClientPicture, {
            props: { contractId: '1' },
            global: { plugins },
        });
        await flushPromises();
        expect(wrapper.get('[data-testid="picture-overdue"]').text()).toBe('—');
        expect(wrapper.get('[data-testid="picture-check"]').text()).toBe('—');
        expect(wrapper.get('[data-testid="picture-used"]').text()).toContain(
            i18n.global.t('contracts.limit.picture.noLimit'),
        );
        expect(wrapper.find('[data-testid="picture-dynamics"]').exists()).toBe(false);
    });

    it('still lets the request go on when the picture cannot be loaded', async () => {
        fetchLimitContext.mockRejectedValue(new Error('boom'));
        const wrapper = mount(LimitClientPicture, {
            props: { contractId: '1' },
            global: { plugins },
        });
        await flushPromises();
        expect(wrapper.text()).toContain(i18n.global.t('contracts.limit.picture.failed'));
    });
});
