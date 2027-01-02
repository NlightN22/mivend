// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';
import { AdminApiError } from '../../api/client';
import { i18n, setLocale } from '../../i18n';
import { useAuthStore } from '../../stores/auth';
import RebateSignedDocuments from '../../components/rebate-documents/RebateSignedDocuments.vue';
import RebateSupplementPrint from '../../components/rebate-documents/RebateSupplementPrint.vue';
import RebateCoveredContracts from '../../components/rebate-documents/RebateCoveredContracts.vue';
import { findingDetail, findingTitle } from '../../utils/orderCheckMessages';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';

const api = vi.hoisted(() => ({
    COVERED_CONTRACTS_CAP: 200,
    fetchSignedDocuments: vi.fn(),
    uploadSignedDocument: vi.fn(),
    fetchRebateDocuments: vi.fn(),
    printRebateSupplement: vi.fn(),
    printRebateAnnex: vi.fn(),
    printRebateReport: vi.fn(),
    fetchCoveredContracts: vi.fn(),
    fetchPartnerContractCandidates: vi.fn(),
    setCoveredContracts: vi.fn(),
}));
vi.mock('../../api/rebateDocuments', () => api);

const UUID = '11111111-1111-4111-8111-111111111111';
const signed = {
    agreementUuid: UUID,
    defaulted: false,
    complete: false,
    blocking: true,
    contracts: [
        {
            contractId: '5',
            contractNumber: 'C-5',
            contractName: 'Main',
            required: ['supplementary-agreement'],
            attached: [],
            missing: ['supplementary-agreement'],
        },
        {
            contractId: '6',
            contractNumber: 'C-6',
            contractName: null,
            required: ['supplementary-agreement'],
            attached: [
                {
                    uuid: 'f1',
                    kind: 'supplementary-agreement',
                    fileName: 'paper.pdf',
                    downloadUrl: '/f/f1',
                },
            ],
            missing: [],
        },
    ],
};

async function setup(permissions: string[]) {
    setActivePinia(createPinia());
    await setLocale('en');
    const auth = useAuthStore();
    vi.spyOn(auth, 'hasPermission').mockImplementation(p => permissions.includes(p));
    vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
    }));
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/:p(.*)*', component: { template: '<i />' } }],
    });
    return { plugins: [i18n, router] };
}

beforeEach(() => vi.clearAllMocks());

describe('signed documents block', () => {
    it('shows missing and attached per covered contract and uploads for the agreement', async () => {
        api.fetchSignedDocuments.mockResolvedValue(signed);
        api.uploadSignedDocument.mockResolvedValue(undefined);
        const wrapper = mount(RebateSignedDocuments, {
            props: { uuid: UUID, canUpload: true },
            global: await setup([]),
        });
        await flushPromises();
        const rows = wrapper.findAll('[data-testid="signed-contract"]');
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain('Missing');
        expect(rows[1].find('a').attributes('href')).toBe('/f/f1');
        const file = new File(['x'], 'signed.pdf', { type: 'application/pdf' });
        const input = rows[0].get('input[type="file"]');
        Object.defineProperty(input.element, 'files', { value: [file] });
        await rows[0].findAll('button')[0].trigger('click');
        await input.trigger('change');
        await flushPromises();
        expect(api.uploadSignedDocument).toHaveBeenCalledWith(
            '5',
            'supplementary-agreement',
            UUID,
            file,
        );
    });

    it('offers no upload without the right and translates an upload refusal by code', async () => {
        api.fetchSignedDocuments.mockResolvedValue(signed);
        const reader = mount(RebateSignedDocuments, {
            props: { uuid: UUID, canUpload: false },
            global: await setup([]),
        });
        await flushPromises();
        expect(reader.find('input[type="file"]').exists()).toBe(false);
        api.uploadSignedDocument.mockRejectedValue(
            new AdminApiError('x', { code: 'CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE' }),
        );
        const writer = mount(RebateSignedDocuments, {
            props: { uuid: UUID, canUpload: true },
            global: await setup([]),
        });
        await flushPromises();
        const input = writer.get('input[type="file"]');
        Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'a.pdf')] });
        await writer.findAll('button')[0].trigger('click');
        await input.trigger('change');
        await flushPromises();
        expect(writer.text()).toContain('Files cannot be attached to this agreement');
    });
});

describe('supplement print block', () => {
    const doc = {
        uuid: 'd1',
        agreementUuid: UUID,
        templateKind: 'rebate-agreement-supplement',
        issuedAt: '2026-12-17T10:00:00Z',
        issuedByName: 'Staff A',
        organizationName: 'Org One',
        downloadUrl: '/rebate-agreement-document/d1',
    };

    it('lists printed documents with the organization and a download link', async () => {
        api.fetchRebateDocuments.mockResolvedValue([doc]);
        const wrapper = mount(RebateSupplementPrint, {
            props: { uuid: UUID, canPrint: true, canOpenTemplates: true, status: 'active' },
            global: await setup([]),
        });
        await flushPromises();
        expect(wrapper.text()).toContain('Printed for: Org One');
        expect(wrapper.find('a[href="/rebate-agreement-document/d1"]').exists()).toBe(true);
    });

    it('links to the templates page for an unapproved template, not for a missing value', async () => {
        api.fetchRebateDocuments.mockResolvedValue([]);
        api.printRebateSupplement.mockRejectedValueOnce(
            new AdminApiError('x', { code: 'TEMPLATE_NOT_APPROVED' }),
        );
        const wrapper = mount(RebateSupplementPrint, {
            props: { uuid: UUID, canPrint: true, canOpenTemplates: true, status: 'active' },
            global: await setup([]),
        });
        await flushPromises();
        await wrapper.get('[data-testid="print-supplement"]').trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('not approved yet');
        expect(wrapper.find('a[href="/commercial-terms/print-templates"]').exists()).toBe(true);
        api.printRebateSupplement.mockRejectedValueOnce(
            new AdminApiError('x', { code: 'TEMPLATE_VALUE_MISSING', names: ['partnerTaxId'] }),
        );
        await wrapper.get('[data-testid="print-supplement"]').trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('Partner tax id');
        expect(wrapper.text()).not.toContain('partnerTaxId');
        expect(wrapper.find('a[href="/commercial-terms/print-templates"]').exists()).toBe(false);
    });

    it('prints the annex, and the report only for an ended month of an agreement that ran', async () => {
        api.fetchRebateDocuments.mockResolvedValue([]);
        const global = await setup([]);
        const props = { uuid: UUID, canPrint: true, canOpenTemplates: true };
        const wrapper = mount(RebateSupplementPrint, {
            props: { ...props, status: 'active' },
            global,
        });
        await flushPromises();
        await wrapper.get('[data-testid="print-annex"]').trigger('click');
        await flushPromises();
        expect(api.printRebateAnnex).toHaveBeenCalledWith(UUID);
        const button = wrapper.get('[data-testid="print-report"]');
        expect(button.attributes('disabled')).toBeDefined();
        await wrapper.get('[data-testid="report-month"] input').setValue('022025');
        await button.trigger('click');
        await flushPromises();
        expect(api.printRebateReport).toHaveBeenCalledWith(UUID, '2025-02');
        const draft = mount(RebateSupplementPrint, {
            props: { ...props, status: 'draft' },
            global,
        });
        await flushPromises();
        expect(draft.find('[data-testid="print-report"]').exists()).toBe(false);
    });

    it('has no print button without the right', async () => {
        api.fetchRebateDocuments.mockResolvedValue([]);
        const wrapper = mount(RebateSupplementPrint, {
            props: { uuid: UUID, canPrint: false, canOpenTemplates: false, status: 'active' },
            global: await setup([]),
        });
        await flushPromises();
        expect(wrapper.find('[data-testid="print-supplement"]').exists()).toBe(false);
    });
});

describe('covered contracts block', () => {
    const covered = [
        { contractId: '5', number: 'C-5', name: 'Main', counterpartyId: '1', isDefault: true },
    ];
    const candidates = [
        {
            contractId: '5',
            number: 'C-5',
            name: 'Main',
            counterpartyId: '1',
            counterpartyName: 'Buyer One',
        },
        {
            contractId: '7',
            number: 'C-7',
            name: null,
            counterpartyId: '1',
            counterpartyName: 'Buyer One',
        },
    ];

    it('says a default list is saved at filing and edits only for a draft', async () => {
        api.fetchCoveredContracts.mockResolvedValue(covered);
        const view = mount(RebateCoveredContracts, {
            props: { uuid: UUID, partnerId: '9', canEdit: false },
            global: await setup([]),
        });
        await flushPromises();
        expect(view.text()).toContain('saved when the agreement is filed');
        expect(view.find('[data-testid="covered-edit"]').exists()).toBe(false);
        expect(view.text()).toContain('draft');
    });

    it('saves the chosen contracts of the partner', async () => {
        api.fetchCoveredContracts.mockResolvedValue(covered);
        api.fetchPartnerContractCandidates.mockResolvedValue(candidates);
        api.setCoveredContracts.mockResolvedValue(undefined);
        const wrapper = mount(RebateCoveredContracts, {
            props: { uuid: UUID, partnerId: '9', canEdit: true },
            global: await setup([]),
        });
        await flushPromises();
        await wrapper.get('[data-testid="covered-edit"]').trigger('click');
        await flushPromises();
        expect(api.fetchPartnerContractCandidates).toHaveBeenCalledWith('9');
        const boxes = wrapper.findAll('input[type="checkbox"]');
        expect(boxes).toHaveLength(2);
        await boxes[1].setValue(true);
        await wrapper.get('[data-testid="covered-save"]').trigger('click');
        await flushPromises();
        expect(api.setCoveredContracts).toHaveBeenCalledWith(UUID, ['5', '7']);
        expect(wrapper.emitted('saved')).toHaveLength(1);
    });

    it('translates a refusal of a foreign contract by code', async () => {
        api.fetchCoveredContracts.mockResolvedValue(covered);
        api.fetchPartnerContractCandidates.mockResolvedValue(candidates);
        api.setCoveredContracts.mockRejectedValue(new Error('rebate.CONTRACT_NOT_OF_PARTNER:7'));
        const wrapper = mount(RebateCoveredContracts, {
            props: { uuid: UUID, partnerId: '9', canEdit: true },
            global: await setup([]),
        });
        await flushPromises();
        await wrapper.get('[data-testid="covered-edit"]').trigger('click');
        await flushPromises();
        await wrapper.get('[data-testid="covered-save"]').trigger('click');
        await flushPromises();
        expect(wrapper.text()).toContain('does not belong to a counterparty of this partner');
    });
});

describe('signed document check message', () => {
    const finding = {
        messageKey: 'manager.signed-document-required.missing',
        facts: { contractNumber: 'C-5', fileKind: 'supplementary-agreement' },
    } as unknown as OrderCheckFinding;

    it('has a title and a detail naming the contract and the kind', async () => {
        await setLocale('en');
        expect(findingTitle(finding.messageKey)).toBe(
            'A covered contract has no signed supplement',
        );
        expect(findingDetail(finding)).toBe('Contract C-5: signed supplement is missing');
        await setLocale('ru');
        expect(findingDetail(finding)).toContain('C-5');
    });
});
