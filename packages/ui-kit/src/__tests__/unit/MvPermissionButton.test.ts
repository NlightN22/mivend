// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MvPermissionButton from '../../components/MvPermissionButton/MvPermissionButton.vue';
import { notify } from '../../composables/notify';

vi.mock('../../composables/notify', () => ({ notify: vi.fn() }));

const REASON = 'No right: create special terms';

describe('MvPermissionButton', () => {
    beforeEach(() => vi.mocked(notify).mockClear());

    it('is a plain button with the right and passes the click through', async () => {
        const wrapper = mount(MvPermissionButton, {
            props: { allowed: true, reason: REASON },
            slots: { default: 'Create' },
        });
        expect(wrapper.find('[data-testid=permission-blocked]').exists()).toBe(false);
        expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
        await wrapper.get('button').trigger('click');
        expect(wrapper.emitted('click')).toHaveLength(1);
        expect(notify).not.toHaveBeenCalled();
    });

    it('stays visible, disabled and explained without the right', () => {
        const wrapper = mount(MvPermissionButton, {
            props: { allowed: false, reason: REASON },
            slots: { default: 'Create' },
        });
        const gate = wrapper.get('[data-testid=permission-blocked]');
        expect(gate.attributes('title')).toBe(REASON);
        expect(wrapper.get(`#${gate.attributes('aria-describedby')}`).text()).toBe(REASON);
        expect(gate.attributes('aria-label')).toBeUndefined();
        expect(wrapper.get('button').text()).toBe('Create');
        expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    });

    it('shows the reason as a toast on a tap or Enter and never fires the action', async () => {
        const action = vi.fn();
        const wrapper = mount(MvPermissionButton, {
            props: { allowed: false, reason: REASON },
            attrs: { onClick: action },
            slots: { default: 'Create' },
        });
        const gate = wrapper.get('[data-testid=permission-blocked]');
        await gate.trigger('click');
        await gate.trigger('keydown.enter');
        await gate.trigger('keydown.space');
        expect(notify).toHaveBeenCalledTimes(3);
        expect(notify).toHaveBeenCalledWith(REASON, 'warning', { ephemeral: true });
        expect(action).not.toHaveBeenCalled();
    });
});
