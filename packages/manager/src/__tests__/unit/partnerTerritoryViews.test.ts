// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, RouterLinkStub, shallowMount } from '@vue/test-utils';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { toPartnerOptions } from '../../api/partnersList';
import { buildPartnerColumns } from '../../components/partners/partnersColumns';
import TerritoryClientCell from '../../components/territories/TerritoryClientCell.vue';
import ManagerCardPage from '../../pages/team/ManagerCardPage.vue';
import CustomersList from '../../components/customers/CustomersList.vue';
import ManagerPartnersList from '../../components/team/ManagerPartnersList.vue';
import { i18n } from '../../i18n';

const granted = new Set<string>();
let tab = 'customers';
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (p: string) => granted.has(p) }),
}));
vi.mock('vue-router', async importOriginal => ({
    ...(await importOriginal<typeof import('vue-router')>()),
    useRoute: () => ({ params: { id: '7' }, query: { tab } }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../../api/managerCard', () => ({
    fetchManagerCard: vi.fn(async () => ({ administratorName: 'Sam Sample' })),
}));

beforeEach(() => {
    granted.clear();
    tab = 'customers';
});

const links = (props: InstanceType<typeof TerritoryClientCell>['$props']): unknown[] =>
    mount(TerritoryClientCell, { props, global: { stubs: { RouterLink: RouterLinkStub } } })
        .findAllComponents(RouterLinkStub)
        .map(link => link.props('to'));

describe('a counterparty row of a territory table', () => {
    const row = { counterpartyId: '5', counterpartyName: 'Acme Trading' };

    it('leads to the partner first, and to the counterparty alone without one', () => {
        const partner = { id: '9', number: '100', name: 'Acme' };
        expect(links({ ...row, partner })).toEqual(['/partners/9', '/customers/5']);
        expect(links({ ...row, partner: null })).toEqual(['/customers/5']);
    });
});

describe('the manager card client tab', () => {
    const open = async (): Promise<{ partners: boolean; counterparties: boolean }> => {
        const page = shallowMount(ManagerCardPage, { global: { plugins: [i18n] } });
        await new Promise(resolve => setTimeout(resolve));
        return {
            partners: page.findComponent(ManagerPartnersList).exists(),
            counterparties: page.findComponent(CustomersList).exists(),
        };
    };

    it('lists partners for a viewer with the partner right, also from an old link', async () => {
        granted.add('ReadPartners');
        expect(await open()).toEqual({ partners: true, counterparties: false });
    });

    it('keeps the counterparties without the partner right, whatever the link asks', async () => {
        tab = 'partners';
        expect(await open()).toEqual({ partners: false, counterparties: true });
    });

    it('asks the partner list for that manager only, on top of the search', () => {
        const { filter } = toPartnerOptions(
            { search: 'acme', conditions: [] },
            toFilterColumns(buildPartnerColumns()),
            '7',
        );
        expect(filter?._and).toEqual([
            { _or: [{ name: { contains: 'acme' } }, { number: { contains: 'acme' } }] },
            { responsibleId: { eq: '7' } },
        ]);
    });
});
