// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: () => true }),
}));
const api = vi.hoisted(() => ({ list: vi.fn(), unlink: vi.fn() }));
vi.mock('../../api/partners', () => ({
    fetchPartnerCounterparties: api.list,
    linkPartnerCounterparty: vi.fn(),
    unlinkPartnerCounterparty: api.unlink,
    partnerErrorKey: (_e: unknown, fallback: string) => fallback,
}));

import PartnerCounterparties from '../../components/partners/PartnerCounterparties.vue';
import PartnerStructureSummary from '../../components/partners/PartnerStructureSummary.vue';

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

const global = {
    plugins: [i18n],
    stubs: { RouterLink: { template: '<a><slot /></a>' }, CounterpartyPicker: true },
};
const row = (id: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
    counterpartyId: id,
    erpId: `erp-${id}`,
    name: `Counterparty ${id}`,
    inn: '7701234567',
    kpp: '770101001',
    isActive: true,
    validFrom: '2026-01-01',
    contractCount: 2,
    ...over,
});

async function render(
    canEdit: boolean,
    users = new Map<string, number>(),
): Promise<ReturnType<typeof mount>> {
    const wrapper = mount(PartnerCounterparties, {
        props: { partnerId: '7', canEdit, portalUsers: users },
        global,
    });
    await flushPromises();
    return wrapper;
}

describe('partner structure counterparties', () => {
    beforeEach(() => {
        api.list.mockReset();
        api.unlink.mockReset();
        setLocale('en');
    });

    it('shows tax id, portal users joined by counterparty and the status of each counterparty', async () => {
        api.list.mockResolvedValue({
            items: [row('1'), row('2', { isActive: false })],
            totalItems: 2,
        });
        const wrapper = await render(false, new Map([['1', 3]]));
        const rows = wrapper.findAll('[data-testid=counterparty-row]');
        expect(rows).toHaveLength(2);
        expect(rows[0].text()).toContain('7701234567 / 770101001');
        expect(rows[0].get('[data-testid=counterparty-users]').text()).toBe('3');
        expect(rows[0].get('[data-testid=counterparty-contracts]').text()).toBe('2');
        expect(rows[0].text()).toContain('Active');
        expect(rows[1].get('[data-testid=counterparty-users]').text()).toBe('—');
        expect(rows[1].text()).toContain('Closed');
    });

    it('marks the role column as in development and offers no remove without the right', async () => {
        api.list.mockResolvedValue({ items: [row('1')], totalItems: 1 });
        const wrapper = await render(false);
        expect(wrapper.text().match(/In development/g)).toHaveLength(1);
        expect(wrapper.text()).not.toContain('Remove');
    });

    it('summarises the structure with real counts and a marked contracts figure', () => {
        const wrapper = mount(PartnerStructureSummary, {
            props: { counterparties: 4, users: '6' },
            global,
        });
        expect(wrapper.text()).toContain('4');
        expect(wrapper.get('[data-testid=structure-summary-users]').text()).toContain('6');
        expect(wrapper.get('[data-testid=structure-summary-contracts]').text()).toContain(
            'In development',
        );
    });

    it('hides the users figure when the portal is not readable', () => {
        const wrapper = mount(PartnerStructureSummary, {
            props: { counterparties: 1, users: null },
            global,
        });
        expect(wrapper.find('[data-testid=structure-summary-users]').exists()).toBe(false);
    });
});
