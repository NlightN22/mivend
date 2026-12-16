// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { defineComponent, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import PlanTotalsPartnersTable from '../../components/plan-totals/PlanTotalsPartnersTable.vue';
import en from '../../i18n/en/planTotals';
import ru from '../../i18n/ru/planTotals';

vi.mock('../../composables/useCardTabTable', () => ({
    useCardTabTable: () => ({
        tableState: ref({}),
        captureView: () => ({}),
        applyView: () => undefined,
        openedWithLink: false,
    }),
}));
vi.mock('../../api/entityFilters', () => ({ withEntityOptions: (columns: unknown) => columns }));

const Table = defineComponent({
    props: ['rows'],
    template:
        '<div><div v-for="row in rows" :key="row.id"><slot name="cell-partner" :data="row" /></div></div>',
});

const item = (partnerId: string, partnerName: string | null): Record<string, unknown> => ({
    partnerId,
    partnerName,
    uncoveredMonths: [],
});

const render = (items: Array<Record<string, unknown>>): ReturnType<typeof mount> =>
    mount(PlanTotalsPartnersTable, {
        props: {
            administratorId: '1',
            list: {
                items: ref(items),
                totalItems: ref(items.length),
                hidden: ref(0),
                loading: ref(false),
                failed: ref(false),
                search: ref(''),
                conditions: ref([]),
                view: ref('all'),
                page: ref(1),
                reload: () => undefined,
            } as never,
        },
        global: {
            plugins: [
                createI18n({ legacy: false, locale: 'en', messages: { en: { planTotals: en } } }),
            ],
            stubs: {
                MvAdvancedDataTable: Table,
                MvFilterChips: true,
                MvNotice: true,
                TableViewsMenu: true,
                RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
            },
        },
    });

describe('plan totals partner link', () => {
    it('opens the partner card by the partner id and not a number or an uuid', () => {
        const link = render([item('42', 'Partner A')]).find('a');
        expect(link.attributes('href')).toBe('/partners/42');
        expect(link.text()).toBe('Partner A');
    });

    it('shows no link for a partner the caller may not read by name', () => {
        expect(
            render([item('43', null)])
                .find('a')
                .exists(),
        ).toBe(false);
    });

    it('states in both languages what the search matches', () => {
        expect(en.searchPartner).toBe('Partner name or number');
        expect(ru.searchPartner).toBe('Название или номер партнёра');
    });
});
