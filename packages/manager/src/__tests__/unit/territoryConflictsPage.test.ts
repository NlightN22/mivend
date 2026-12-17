// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import enConflicts from '../../i18n/en/territoryConflicts';
import ruConflicts from '../../i18n/ru/territoryConflicts';
import { buildConflictColumns } from '../../components/territories/conflictColumns';
import TerritoryConflictsPage from '../../pages/territories/TerritoryConflictsPage.vue';

const fetchPage = vi.hoisted(() => vi.fn());
vi.mock('../../api/partnerTerritoryConflicts', () => ({
    fetchPartnerTerritoryConflicts: fetchPage,
}));
vi.mock('../../components/territories/TerritoryConflictsTable.vue', () => ({
    default: {
        props: ['rows'],
        template:
            '<ul><li v-for="r in rows" :key="r.id">{{ r.partner }}|{{ r.member }}|{{ r.territories }}</li></ul>',
    },
}));
vi.mock('../../composables/useUrlSyncedState', () => ({
    useUrlSyncedState: () => ({ fromQuery: () => undefined, toQuery: () => undefined }),
}));

vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
);

describe('territory conflicts page', () => {
    it('shows one row per partner and channel with the territories of its counterparties', async () => {
        fetchPage.mockResolvedValue({
            totalItems: 1,
            items: [
                {
                    partnerId: '7',
                    partnerNumber: '1001',
                    partnerName: 'Partner A',
                    channelName: 'Wholesale',
                    memberTerritory: { name: 'North' },
                    territories: [
                        { name: 'South', counterpartyCount: 2 },
                        { name: 'East', counterpartyCount: 1 },
                    ],
                    counterpartyCount: 3,
                },
            ],
        });
        const i18n = createI18n({
            legacy: false,
            locale: 'en',
            messages: { en: { territoryConflicts: enConflicts } } as never,
        });
        const wrapper = mount(TerritoryConflictsPage, {
            global: { plugins: [i18n, createPinia()] },
        });
        await flushPromises();
        expect(wrapper.text()).toContain('1001 · Partner A|North|South (2), East (1)');
    });

    it('declares exactly one primary mobile column and a Russian label for every column', () => {
        const columns = buildConflictColumns();
        expect(columns.filter(c => c.mobile?.primary)).toHaveLength(1);
        expect(Object.keys(ruConflicts.columns).sort()).toEqual(
            Object.keys(enConflicts.columns).sort(),
        );
        expect(columns.map(c => c.field).sort()).toEqual(
            ['channel', 'member', 'partner', 'territories'].sort(),
        );
    });
});
