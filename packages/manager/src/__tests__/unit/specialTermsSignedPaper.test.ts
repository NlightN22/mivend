// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';

import SpecialTermsSignedPaper from '../../components/special-terms/SpecialTermsSignedPaper.vue';
import en from '../../i18n/en/specialTermsSignedPaper';

const paper = {
    subjectUuid: '11111111-1111-4111-8111-111111111111',
    contractId: '1',
    contractNumber: '1000000007',
    required: ['signed-commitment'],
    missing: ['signed-commitment'],
    attached: [] as Array<{ uuid: string; kind: string; fileName: string; downloadUrl: string }>,
};
const fetchSignedPaper = vi.fn();

vi.mock('../../api/specialTermsSignedPaper', () => ({
    fetchSignedPaper: (...args: unknown[]) => fetchSignedPaper(...args),
    uploadSignedPaper: vi.fn(),
}));

const i18n = createI18n({
    legacy: false,
    locale: 'en',
    messages: { en: { specialTermsSignedPaper: en, common: { retry: 'Retry' } } },
});

async function render(canUpload: boolean) {
    const wrapper = mount(SpecialTermsSignedPaper, {
        props: { entryId: '5', canUpload },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
}

describe('SpecialTermsSignedPaper', () => {
    it('offers the upload while the paper is missing', async () => {
        fetchSignedPaper.mockResolvedValue(paper);
        const wrapper = await render(true);
        expect(wrapper.text()).toContain('Not attached');
        expect(wrapper.text()).toContain('Attach the signed paper');
    });

    it('lists the attached paper as a download and shows the missing right as a note', async () => {
        fetchSignedPaper.mockResolvedValue({
            ...paper,
            missing: [],
            attached: [
                {
                    uuid: 'u',
                    kind: 'signed-commitment',
                    fileName: 'paper.pdf',
                    downloadUrl: '/contract-file/u',
                },
            ],
        });
        const wrapper = await render(false);
        expect(wrapper.find('a').attributes('href')).toBe('/contract-file/u');
        expect(wrapper.text()).toContain('Attached');
        fetchSignedPaper.mockResolvedValue(paper);
        expect((await render(false)).text()).toContain('Attaching needs the right');
    });

    it('says to link a commitment when the terms have none', async () => {
        fetchSignedPaper.mockResolvedValue(null);
        expect((await render(true)).text()).toContain('Link a contract commitment');
    });
});
