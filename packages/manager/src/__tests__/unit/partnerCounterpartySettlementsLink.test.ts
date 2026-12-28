// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import { counterpartySettlementsPath } from '../../utils/counterpartyCard';

const rights = vi.hoisted(() => new Set<string>());
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (name: string) => rights.has(name) }),
}));
vi.mock('../../api/counterpartyMetrics', () => ({ fetchCounterpartyMetrics: vi.fn() }));

import PartnerCounterpartyRow from '../../components/partners/PartnerCounterpartyRow.vue';

const item = {
    counterpartyId: '9',
    name: 'Shot Trading Ltd',
    inn: '770',
    kpp: null,
    isActive: true,
    contractCount: 2,
};
const mountRow = (): ReturnType<typeof mount> =>
    mount(PartnerCounterpartyRow, {
        props: { partnerId: '7', item: item as never, users: 1, canEdit: false },
        global: {
            plugins: [i18n],
            stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } },
        },
    });

describe('settlements link of a counterparty row', () => {
    beforeEach(() => {
        setLocale('en');
        rights.clear();
    });

    it('builds the settlements tab path under the partner or the plain card', () => {
        expect(counterpartySettlementsPath('9', '7')).toBe(
            '/partners/7/counterparties/9?tab=settlements',
        );
        expect(counterpartySettlementsPath('9')).toBe('/customers/9?tab=settlements');
    });

    it('is a link to the settlements tab with the settlement right and absent without it', async () => {
        rights.add('ReadSettlementDocument');
        const w = mountRow();
        await flushPromises();
        expect(w.get('[data-testid=counterparty-settlements-link]').attributes('href')).toBe(
            '/partners/7/counterparties/9?tab=settlements',
        );
        rights.clear();
        const off = mountRow();
        expect(off.find('[data-testid=counterparty-settlements-link]').exists()).toBe(false);
        const note = off.get('[data-testid=counterparty-settlements-disabled]');
        expect(note.attributes('aria-disabled')).toBe('true');
        expect(note.attributes('title')).toContain('right to read settlements');
    });
});
