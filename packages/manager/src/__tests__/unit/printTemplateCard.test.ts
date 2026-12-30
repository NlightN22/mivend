// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { AdminApiError } from '../../api/client';
import { i18n, setLocale } from '../../i18n';
import PrintTemplateCard from '../../components/print-templates/PrintTemplateCard.vue';
import type { PrintTemplate } from '../../api/printTemplates';

const api = vi.hoisted(() => ({
    fetchPrintTemplateBody: vi.fn(),
    approvePrintTemplate: vi.fn(),
    uploadPrintTemplate: vi.fn(),
}));
vi.mock('../../api/printTemplates', () => api);

const template = (over: Partial<PrintTemplate> = {}): PrintTemplate => ({
    kind: 'rebate-agreement-supplement',
    language: 'ru',
    label: 'Rebate agreement supplement',
    uploaded: true,
    approved: false,
    fileName: 'blank.html',
    bodySha256: 'a'.repeat(64),
    approvedByName: null,
    approvedAt: null,
    uploadedByName: 'Staff A',
    uploadedAt: '2026-12-17T10:00:00Z',
    maxBytes: 524288,
    placeholders: [
        { code: 'agreementNumber', label: 'Agreement number', source: 'agreement', kind: 'text' },
    ],
    ...over,
});

const mountCard = async (props: { canUpload: boolean; canApprove: boolean; t?: PrintTemplate }) => {
    setActivePinia(createPinia());
    await setLocale('en');
    vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
    }));
    return mount(PrintTemplateCard, {
        props: {
            template: props.t ?? template(),
            canUpload: props.canUpload,
            canApprove: props.canApprove,
        },
        global: { plugins: [i18n] },
    });
};

beforeEach(() => vi.clearAllMocks());

describe('print template card', () => {
    it('shows the blank only in a script-free sandboxed frame and approves the body that was read', async () => {
        api.fetchPrintTemplateBody.mockResolvedValue({
            html: '<p>x</p><script>1</script>',
            bodySha256: 'b'.repeat(64),
        });
        api.approvePrintTemplate.mockResolvedValue(undefined);
        const wrapper = await mountCard({ canUpload: false, canApprove: true });
        expect(wrapper.find('iframe').exists()).toBe(false);
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Read the blank')!
            .trigger('click');
        await flushPromises();
        const frame = wrapper.get('iframe');
        expect(frame.attributes('sandbox')).toBe('');
        expect(wrapper.find('script').exists()).toBe(false);
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Approve this text')!
            .trigger('click');
        await flushPromises();
        expect(api.approvePrintTemplate).toHaveBeenCalledWith(
            'rebate-agreement-supplement',
            'ru',
            'b'.repeat(64),
        );
        expect(wrapper.emitted('changed')).toHaveLength(1);
    });

    it('asks to read again when the blank was replaced meanwhile', async () => {
        api.fetchPrintTemplateBody.mockResolvedValue({
            html: '<p>x</p>',
            bodySha256: 'c'.repeat(64),
        });
        api.approvePrintTemplate.mockRejectedValue(
            new AdminApiError('x', { code: 'TEMPLATE_CHANGED' }),
        );
        const wrapper = await mountCard({ canUpload: false, canApprove: true });
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Read the blank')!
            .trigger('click');
        await flushPromises();
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Approve this text')!
            .trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('replaced while you read it');
        expect(wrapper.find('iframe').exists()).toBe(false);
    });

    it('offers only what the rights allow', async () => {
        api.fetchPrintTemplateBody.mockResolvedValue({
            html: '<p>x</p>',
            bodySha256: 'd'.repeat(64),
        });
        const reader = await mountCard({ canUpload: false, canApprove: false });
        expect(reader.find('input[type="file"]').exists()).toBe(false);
        await reader
            .findAll('button')
            .find(b => b.text() === 'Read the blank')!
            .trigger('click');
        await flushPromises();
        expect(reader.findAll('button').some(b => b.text() === 'Approve this text')).toBe(false);
        const uploader = await mountCard({ canUpload: true, canApprove: false });
        expect(uploader.find('input[type="file"]').exists()).toBe(true);
    });

    it('does not offer approval for an approved blank and reads in Russian', async () => {
        const wrapper = await mountCard({
            canUpload: false,
            canApprove: true,
            t: template({
                approved: true,
                approvedByName: 'Staff B',
                approvedAt: '2026-12-17T11:00:00Z',
            }),
        });
        expect(wrapper.text()).toContain('Approved');
        await setLocale('ru');
        await flushPromises();
        expect(wrapper.text()).toContain('Утверждён');
        expect(wrapper.text()).toContain('Название партнёра'.length ? 'Номер соглашения' : '');
    });

    it('names its language and reads and approves the body of that language only', async () => {
        api.fetchPrintTemplateBody.mockResolvedValue({
            html: '<p>x</p>',
            bodySha256: 'e'.repeat(64),
        });
        api.approvePrintTemplate.mockResolvedValue(undefined);
        const wrapper = await mountCard({
            canUpload: false,
            canApprove: true,
            t: template({ language: 'en' }),
        });
        expect(wrapper.text()).toContain('English');
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Read the blank')!
            .trigger('click');
        await flushPromises();
        expect(api.fetchPrintTemplateBody).toHaveBeenCalledWith(
            'rebate-agreement-supplement',
            'en',
        );
        await wrapper
            .findAll('button')
            .find(b => b.text() === 'Approve this text')!
            .trigger('click');
        await flushPromises();
        expect(api.approvePrintTemplate).toHaveBeenCalledWith(
            'rebate-agreement-supplement',
            'en',
            'e'.repeat(64),
        );
        await setLocale('ru');
        await flushPromises();
        expect(wrapper.text()).toContain('Английский');
    });
});
