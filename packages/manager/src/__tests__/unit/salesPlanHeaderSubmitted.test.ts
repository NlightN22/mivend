// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('vue-i18n', async importOriginal => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('../../stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }));
vi.mock('../../composables/useSalesPlanCancellation', () => ({
    useSalesPlanCancellation: () => ({}),
}));
vi.mock('../../utils/planningModelLabels', () => ({
    granularityLabel: () => '',
    policyLabel: () => '',
}));
vi.mock('@mivend/ui-kit', () => {
    const slot = { template: '<span><slot /></span>' };
    return {
        MvButton: {
            props: ['disabled'],
            template: '<button :disabled="disabled"><slot /></button>',
        },
        MvStatusBadge: { template: '<em><slot /></em>' },
        MvCopyButton: slot,
        MvFormField: slot,
        MvInput: slot,
        MvModal: slot,
        MvNotice: slot,
    };
});

import SalesPlanHeader from '../../components/sales-plans/SalesPlanHeader.vue';

function header(parts: { partsPending: boolean; nothingToSubmit: boolean }) {
    const latestVersion = { id: '1', status: 'draft', basis: 'orders' };
    const plan = {
        id: '1',
        number: '100',
        latestVersion,
        canEdit: true,
        warnings: [],
        periodStart: '2027-01-01',
        periodEnd: '2027-01-31',
    };
    return mount(SalesPlanHeader, {
        props: {
            card: { plan, versions: [] } as never,
            version: null,
            busy: false,
            actionError: false,
            ...parts,
        },
        global: {
            stubs: {
                RouterLink: true,
                GlossaryHint: true,
                SalesPlanCancelAction: true,
                SalesPlanCancellation: true,
                SalesPlanOverlapNotice: true,
            },
        },
    });
}
const badges = (wrapper: ReturnType<typeof header>): string[] =>
    wrapper.findAll('em').map(b => b.text());
const withdraw = (wrapper: ReturnType<typeof header>) =>
    wrapper.findAll('button').find(b => b.text() === 'salesPlans.card.withdraw')!;

describe('SalesPlanHeader with parts under approval', () => {
    it('shows only "on approval" and no withdrawal once everything is sent', () => {
        const wrapper = header({ partsPending: true, nothingToSubmit: true });
        expect(badges(wrapper)).toEqual(['salesPlans.status.submitted']);
        expect(withdraw(wrapper).attributes('disabled')).toBeDefined();
    });

    it('keeps the draft badge while some parts are still to send', () => {
        const wrapper = header({ partsPending: true, nothingToSubmit: false });
        expect(badges(wrapper)).toEqual(['salesPlans.status.draft', 'salesPlans.status.submitted']);
        expect(withdraw(wrapper).attributes('disabled')).toBeDefined();
    });

    it('allows withdrawal of a draft with nothing under approval', () => {
        const wrapper = header({ partsPending: false, nothingToSubmit: false });
        expect(withdraw(wrapper).attributes('disabled')).toBeUndefined();
    });
});
