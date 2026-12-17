// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import MvHelpHint from '../../components/MvHelpHint/MvHelpHint.vue';

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

describe('MvHelpHint', () => {
    it('is a labelled button that opens the definition and takes extra content', async () => {
        const wrapper = mount(MvHelpHint, {
            props: { label: 'What is a partner?', title: 'Partner', text: 'A commercial unit.' },
            slots: { default: '<a href="/docs">More</a>' },
            attachTo: document.body,
        });
        const button = wrapper.get('[data-testid=help-hint-button]');
        expect(button.attributes('aria-label')).toBe('What is a partner?');
        await button.trigger('click');
        const panel = document.body.querySelector('[data-testid=help-hint-panel]');
        expect(panel?.textContent).toContain('A commercial unit.');
        expect(panel?.querySelector('a')?.textContent).toBe('More');
        wrapper.unmount();
    });
});
