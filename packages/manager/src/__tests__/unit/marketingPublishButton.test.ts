// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';

const api = vi.hoisted(() => ({ publish: vi.fn() }));
vi.mock('../../api/marketing', () => ({ publishMarketingActivity: api.publish }));

import MarketingPublishButton from '../../pages/marketing/MarketingPublishButton.vue';

const allow = (): void => {
    (useAuthStore() as unknown as { administrator: unknown }).administrator = {
        user: { roles: [{ permissions: ['RequestDiscountGrantApproval'] }] },
    };
};
const mountButton = (props: { status: string; modelValue: boolean }) =>
    mount(MarketingPublishButton, {
        props: { activityId: '4', ...props },
        global: { plugins: [i18n] },
    });

describe('marketing activity publish button', () => {
    beforeEach(() => {
        setLocale('en');
        api.publish.mockReset();
        setActivePinia(createPinia());
    });

    it('is offered only with the right and a settled activity, or to withdraw', async () => {
        expect(mountButton({ status: 'active', modelValue: false }).find('button').exists()).toBe(
            false,
        );
        allow();
        expect(mountButton({ status: 'pending', modelValue: false }).find('button').exists()).toBe(
            false,
        );
        expect(mountButton({ status: 'rejected', modelValue: true }).find('button').exists()).toBe(
            true,
        );
        expect(mountButton({ status: 'active', modelValue: false }).find('button').exists()).toBe(
            true,
        );
    });

    it('shows, then withdraws, reporting the server value', async () => {
        allow();
        api.publish.mockResolvedValue(true);
        const w = mountButton({ status: 'active', modelValue: false });
        expect(w.get('button').text()).toBe('Show to customers');
        await w.get('button').trigger('click');
        await flushPromises();
        expect(api.publish).toHaveBeenCalledWith('4', true);
        expect(w.emitted('update:modelValue')).toEqual([[true]]);
        await w.setProps({ modelValue: true });
        expect(w.get('button').text()).toBe('Withdraw from customers');
    });

    it('says so when the call fails and keeps the value', async () => {
        allow();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        api.publish.mockRejectedValue(new Error('boom'));
        const w = mountButton({ status: 'active', modelValue: false });
        await w.get('button').trigger('click');
        await flushPromises();
        expect(w.emitted('update:modelValue')).toBeUndefined();
        expect(w.text()).toContain('Could not change the visibility');
    });
});
