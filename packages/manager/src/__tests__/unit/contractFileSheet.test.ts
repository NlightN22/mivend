// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../../api/client';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ issueContractFileSheet: vi.fn() }));
const gate = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../composables/usePermissionGate', () => ({
    usePermissionGate: () => ({
        allowed: {
            get value() {
                return gate.allowed;
            },
        },
        reason: { value: 'You have no right for managing contract files.' },
    }),
}));
vi.mock('../../api/contractDocuments', () => ({
    issueContractFileSheet: api.issueContractFileSheet,
}));

import ContractFileSheet from '../../components/customers/ContractFileSheet.vue';

const mountIt = (
    sheet: unknown = undefined,
    allowed = true,
    canOpenTemplates = true,
): ReturnType<typeof mount> => {
    gate.allowed = allowed;
    return mount(ContractFileSheet, {
        props: { fileUuid: 'f-1', sheet: sheet as never, canOpenTemplates },
        global: { plugins: [i18n], stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });
};

describe('ContractFileSheet', () => {
    beforeEach(async () => {
        api.issueContractFileSheet.mockReset().mockResolvedValue(undefined);
        vi.stubGlobal(
            'matchMedia',
            vi.fn(() => ({
                matches: false,
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            })),
        );
        await setLocale('en');
    });

    it('issues the sheet of the file and tells the list to reload', async () => {
        const wrapper = mountIt();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(api.issueContractFileSheet).toHaveBeenCalledWith('f-1');
        expect(wrapper.emitted('issued')).toHaveLength(1);
    });

    it('links the issued sheet instead of offering to issue again', () => {
        const wrapper = mountIt({ number: '1000000007', downloadUrl: '/contract-document/u-1' });
        const link = wrapper.find('[data-testid="sheet-download"]');
        expect(link.attributes('href')).toBe('/contract-document/u-1');
        expect(link.text()).toContain('Registration sheet');
        expect(wrapper.find('button').exists()).toBe(false);
    });

    it('shows the issue action disabled with the reason, never hidden, without the right', () => {
        const wrapper = mountIt(undefined, false);
        const blocked = wrapper.find('[data-testid="permission-blocked"]');
        expect(blocked.exists()).toBe(true);
        expect(blocked.attributes('title')).toContain('managing contract files');
    });

    it('says where to upload the body when no approved template exists', async () => {
        api.issueContractFileSheet.mockRejectedValue(
            new AdminApiError('x', { code: 'TEMPLATE_NOT_APPROVED' }),
        );
        const wrapper = mountIt();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(wrapper.find('[data-testid="sheet-needs-template"]').exists()).toBe(true);
        expect(wrapper.emitted('issued')).toBeUndefined();
    });

    it('shows a translated refusal for a file that is not confirmed', async () => {
        api.issueContractFileSheet.mockRejectedValue(
            new AdminApiError('x', { code: 'CONTRACT_FORM_FILE_NOT_CONFIRMED' }),
        );
        const wrapper = mountIt();
        await wrapper.find('button').trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('Confirm the signature of the file first');
    });
});
