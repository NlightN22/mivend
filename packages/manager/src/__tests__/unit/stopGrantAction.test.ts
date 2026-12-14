// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import StopGrantAction from '../../components/commercial-terms/StopGrantAction.vue';

const mountAction = (props: Partial<InstanceType<typeof StopGrantAction>['$props']> = {}) =>
    mount(StopGrantAction, {
        props: {
            stoppedAt: null,
            stoppedByName: null,
            stopReason: null,
            allowed: true,
            stop: async () => {},
            ...props,
        },
        global: { plugins: [i18n], stubs: { teleport: true } },
    });

describe('early stop of a grant', () => {
    beforeEach(() => setLocale('en'));
    afterEach(() => vi.restoreAllMocks());

    it('offers nothing without the right, and shows a stop instead of the button', () => {
        expect(mountAction({ allowed: false }).find('button').exists()).toBe(false);
        const stopped = mountAction({
            stoppedAt: '2030-05-02T10:00:00.000Z',
            stoppedByName: 'Manager One',
            stopReason: 'season closed',
        });
        expect(stopped.find('button').exists()).toBe(false);
        expect(stopped.text()).toContain('Manager One');
        expect(stopped.text()).toContain('season closed');
    });

    it('asks for a reason and sends it trimmed', async () => {
        const stop = vi.fn(async () => {});
        const wrapper = mountAction({ stop });
        await wrapper.find('[data-testid="grant-stop"]').trigger('click');
        await wrapper.find('form').trigger('submit');
        expect(stop).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('Give a reason');
        await wrapper.find('textarea').setValue('  closed  ');
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        expect(stop).toHaveBeenCalledWith('closed');
        expect(wrapper.find('form').exists()).toBe(false);
    });

    it('keeps the form open when the server refuses', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const wrapper = mountAction({ stop: () => Promise.reject(new Error('no')) });
        await wrapper.find('[data-testid="grant-stop"]').trigger('click');
        await wrapper.find('textarea').setValue('closed');
        await wrapper.find('form').trigger('submit');
        await flushPromises();
        expect(wrapper.text()).toContain('Could not stop');
    });
});
