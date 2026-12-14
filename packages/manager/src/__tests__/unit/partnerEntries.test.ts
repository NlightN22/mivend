// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mount, RouterLinkStub } from '@vue/test-utils';
import { getDashboardKpiCards } from '../../api/dashboard-config';
import { fetchDashboardData, UNASSIGNED_PARTNERS_OPTIONS } from '../../api/dashboard';
import { toPartnerOptions, toggleUnassignedCondition } from '../../api/partnersList';
import { buildPartnerColumns } from '../../components/partners/partnersColumns';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import QuickActionsPanel from '../../components/dashboard/QuickActionsPanel.vue';
import { useNavItems } from '../../composables/useNavItems';
import { adminApi } from '../../api/client';
import { i18n } from '../../i18n';

const granted = new Set<string>();
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (p: string) => granted.has(p) }),
}));
vi.mock('../../api/client', () => ({ adminApi: vi.fn() }));

const ROLES = [null, 'manager', 'operator', 'department-head', 'general-director'];
const targets = (partners: boolean, registry = false): string[] =>
    ROLES.flatMap(role => getDashboardKpiCards(role, partners, registry).map(card => card.to));

beforeEach(() => {
    granted.clear();
    granted.add('ReadCustomer');
});

describe('entries with the partner right', () => {
    it('never leads a dashboard tile to the counterparty list', () => {
        expect(targets(true).filter(to => to.startsWith('/customers'))).toEqual([]);
        expect(targets(true)).toContain('/partners');
        expect(targets(true, true).filter(to => to.startsWith('/customers'))).toEqual([]);
        expect(targets(false, true)).toContain('/customers');
        expect(targets(false).filter(to => to.startsWith('/customers'))).toEqual([]);
    });

    it('opens the unassigned tile on the list filter it counts', () => {
        const card = getDashboardKpiCards('general-director', true).find(
            c => c.key === 'unassigned-partners',
        )!;
        expect(card.to).toMatch(/^\/partners\?pfilters=.+/);
        const filter = toPartnerOptions(
            { search: '', conditions: toggleUnassignedCondition([]) },
            toFilterColumns(buildPartnerColumns()),
        ).filter;
        expect(UNASSIGNED_PARTNERS_OPTIONS.filter).toEqual(filter);
    });

    it('counts partners instead of counterparties', async () => {
        vi.mocked(adminApi).mockImplementation(async (document: unknown) => {
            const name = JSON.stringify(document);
            if (name.includes('DashboardPartners'))
                return {
                    visiblePartners: { totalItems: 12 },
                    unassignedPartners: { totalItems: 3 },
                };
            throw new Error('not part of this test');
        });
        const { data, failed } = await fetchDashboardData(true);
        expect([data.myClientsCount, data.unassignedClientsCount]).toEqual([12, 3]);
        expect(failed.clients).toBeUndefined();
    });

    it('puts Partners in the phone tab bar instead of Counterparties, once', () => {
        granted.add('ReadPartners');
        const { menuItems, mobileNavItems, moreSheetItems } = useNavItems(ref(0));
        const paths = [
            ...menuItems.value.flatMap(i => [i, ...(i.children ?? [])]).map(i => i.path),
            ...mobileNavItems.value.map(i => i.path),
            ...moreSheetItems.value.map(i => i.path),
        ];
        expect(paths).not.toContain('/customers');
        expect(mobileNavItems.value.map(i => i.key)).toContain('partners');
        expect(moreSheetItems.value.map(i => i.key)).not.toContain('partners');
    });
});

describe('quick actions', () => {
    const links = (): unknown[] =>
        mount(QuickActionsPanel, {
            global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } },
        })
            .findAllComponents(RouterLinkStub)
            .map(link => link.props('to'));

    it('offers the counterparty search only to the registry right without the partner right', () => {
        expect(links()).toEqual(['/discounts?source=requests']);
        granted.add('ReadCounterpartyRegistry');
        expect(links()).toEqual(['/customers', '/discounts?source=requests']);
    });

    it('leads to partners, and to the creation page only with the edit right', () => {
        granted.add('ReadPartners');
        granted.add('ReadCounterpartyRegistry');
        expect(links()).toEqual(['/partners', '/discounts?source=requests']);
        granted.add('EditPartners');
        expect(links()).toEqual(['/partners', '/discounts?source=requests', '/partners/new']);
    });
});
