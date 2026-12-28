// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';

import en from '../../i18n/en/specialTermsForm';

const api = vi.hoisted(() => ({
    fetchSpecialTermsForms: vi.fn(),
    printSpecialTermsForm: vi.fn(),
    printBlankSpecialTermsForm: vi.fn(),
}));
vi.mock('../../api/specialTermsForm', () => api);

import SpecialTermsPaperForm from '../../components/special-terms/SpecialTermsPaperForm.vue';

const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: { en: { specialTermsForm: en, common: { retry: 'Retry' }, printTemplates: {} } },
});
const FORM = {
    uuid: 'u1',
    number: '3',
    entryId: '7',
    issuedAt: '2027-01-10T10:00:00Z',
    issuedByName: 'Ann Staff',
    downloadUrl: '/special-terms-form/u1',
};
const mountIt = (canPrint = true): ReturnType<typeof mount> =>
    mount(SpecialTermsPaperForm, {
        props: { entryId: '7', termsNumber: '1000000042', canPrint, canOpenTemplates: false },
        global: { plugins: [i18n], stubs: { RouterLink: true } },
    });

describe('SpecialTermsPaperForm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.fetchSpecialTermsForms.mockResolvedValue([FORM]);
    });

    it('lists the printed forms with a download link', async () => {
        const w = mountIt();
        await flushPromises();
        expect(w.findAll('[data-testid="paper-form-row"]')).toHaveLength(1);
        expect(w.find('a.paper__download').attributes('href')).toBe('/special-terms-form/u1');
    });

    it('prints a form and reloads the list', async () => {
        api.printSpecialTermsForm.mockResolvedValue(FORM);
        const w = mountIt();
        await flushPromises();
        await w.find('[data-testid="print-terms-form"]').trigger('click');
        await flushPromises();
        expect(api.printSpecialTermsForm).toHaveBeenCalledWith('7');
        expect(api.fetchSpecialTermsForms).toHaveBeenCalledTimes(2);
    });

    it('shows the buttons disabled with the missing right named instead of hiding them', async () => {
        const w = mountIt(false);
        await flushPromises();
        expect(w.find('[data-testid="print-terms-form"]').attributes('disabled')).toBeDefined();
        expect(w.find('[data-testid="print-blank-form"]').attributes('disabled')).toBeDefined();
        expect(w.find('[data-testid="print-needs-right"]').text()).toContain('right');
    });
});
