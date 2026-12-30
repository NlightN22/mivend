// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import EdoIdModal from '../../components/EdoIdModal.vue';

const mountModal = (save: (v: string) => Promise<string | null>): ReturnType<typeof mount> =>
    mount(EdoIdModal, {
        props: { title: 'EDO', initial: 'old', save },
        global: { plugins: [i18n], stubs: { teleport: true } },
    });

describe('EDO id modal', () => {
    it('saves the trimmed value and reports what the server kept', async () => {
        await setLocale('en');
        const save = vi.fn().mockResolvedValue('new');
        const modal = mountModal(save);
        await modal.get('[data-testid="edo-id-input"]').setValue('  new  ');
        await modal.get('form').trigger('submit');
        await flushPromises();
        expect(save).toHaveBeenCalledWith('new');
        expect(modal.emitted('saved')).toEqual([['new']]);
    });

    it('stays open and says so when the save fails', async () => {
        await setLocale('en');
        const modal = mountModal(() => Promise.reject(new Error('no')));
        await modal.get('form').trigger('submit');
        await flushPromises();
        expect(modal.find('[data-testid="edo-id-failed"]').exists()).toBe(true);
        expect(modal.emitted('saved')).toBeUndefined();
    });
});
