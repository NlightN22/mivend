// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import OrganizationFactsModal from '../../components/settings/OrganizationFactsModal.vue';

const mountModal = (save: (v: { signerBasis: string; email: string }) => Promise<unknown>) =>
    mount(OrganizationFactsModal, {
        props: {
            title: 'Facts',
            initial: { signerBasis: null, email: 'old@example.test' },
            save: save as never,
        },
        global: { plugins: [i18n], stubs: { teleport: true } },
    });

describe('organization contract facts modal', () => {
    it('saves the trimmed basis and e-mail and reports what the server kept', async () => {
        await setLocale('en');
        const save = vi.fn().mockResolvedValue({ signerBasis: 'the charter', email: null });
        const modal = mountModal(save);
        await modal.get('[data-testid="facts-basis-input"]').setValue('  the charter ');
        await modal.get('[data-testid="facts-email-input"]').setValue('');
        await modal.get('form').trigger('submit');
        await flushPromises();
        expect(save).toHaveBeenCalledWith({ signerBasis: 'the charter', email: '' });
        expect(modal.emitted('saved')).toEqual([[{ signerBasis: 'the charter', email: null }]]);
    });

    it('says in words that a contract cannot be printed without the basis, and stays open on failure', async () => {
        await setLocale('en');
        const modal = mountModal(() => Promise.reject(new Error('no')));
        expect(modal.text()).toContain('cannot be printed while it is empty');
        await modal.get('form').trigger('submit');
        await flushPromises();
        expect(modal.find('[data-testid="facts-failed"]').exists()).toBe(true);
        expect(modal.emitted('saved')).toBeUndefined();
    });
});
