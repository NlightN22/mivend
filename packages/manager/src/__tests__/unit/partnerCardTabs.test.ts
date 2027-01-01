// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import {
    attentionIssues,
    partnerTabFromQuery,
    structureOperations,
    visiblePartnerTabs,
} from '../../api/partnerCardTabs';
import { usePartnerCardTabs } from '../../composables/usePartnerCardTabs';
import enPartners from '../../i18n/en/partners';
import ruPartners from '../../i18n/ru/partners';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

const all = (_: string): boolean => true;
const none = (_: string): boolean => false;

describe('partner card tabs visibility', () => {
    it('shows every tab with every right', () => {
        expect(visiblePartnerTabs(all)).toEqual([
            'overview',
            'structure',
            'sites',
            'finance',
            'risk',
            'portal',
            'history',
        ]);
    });

    it('hides the tabs whose right is missing', () => {
        expect(visiblePartnerTabs(none)).toEqual(['overview', 'structure', 'sites', 'risk']);
        expect(visiblePartnerTabs(p => p === 'ReadCounterpartyCredit')).toContain('finance');
        expect(visiblePartnerTabs(p => p === 'ReadCounterpartyCredit')).not.toContain('portal');
        expect(visiblePartnerTabs(p => p === 'ManageCounterpartyPortalAccess')).toContain('portal');
        expect(visiblePartnerTabs(p => p === 'ManagePartnerStructure')).toContain('history');
    });

    it('falls back to the overview for an unknown or forbidden tab', () => {
        const allowed = visiblePartnerTabs(none);
        expect(partnerTabFromQuery('sites', allowed)).toBe('sites');
        expect(partnerTabFromQuery('finance', allowed)).toBe('overview');
        expect(partnerTabFromQuery('nope', allowed)).toBe('overview');
        expect(partnerTabFromQuery(['structure', 'sites'], allowed)).toBe('structure');
        expect(partnerTabFromQuery(undefined, allowed)).toBe('overview');
    });
});

describe('partner card attention list', () => {
    it('lists what is missing from the loaded data', () => {
        expect(attentionIssues({ reviewReason: 'oversized', responsibleName: null }, 0)).toEqual([
            'review',
            'noManager',
            'noSites',
        ]);
    });

    it('stays empty for a complete partner and does not guess before the sites load', () => {
        expect(attentionIssues({ reviewReason: null, responsibleName: 'A' }, 2)).toEqual([]);
        expect(attentionIssues({ reviewReason: null, responsibleName: 'A' }, null)).toEqual([]);
    });
});

describe('structure operations', () => {
    it('disables move and split below two counterparties and adds resolve in review', () => {
        const ops = structureOperations({ reviewReason: null }, 1);
        expect(ops.map(o => [o.kind, o.disabled])).toEqual([
            ['move', true],
            ['split', true],
            ['merge', false],
        ]);
        expect(structureOperations({ reviewReason: 'unknown' }, 3).map(o => o.kind)).toContain(
            'resolve',
        );
    });
});

describe('usePartnerCardTabs', () => {
    async function mountAt(
        url: string,
        has: (p: string) => boolean,
    ): Promise<{ api: ReturnType<typeof usePartnerCardTabs>; router: Router }> {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [{ path: '/partners/:id', component: { render: () => null } }],
        });
        await router.push(url);
        let api!: ReturnType<typeof usePartnerCardTabs>;
        mount(
            defineComponent({
                setup() {
                    api = usePartnerCardTabs(has);
                    return () => h('div');
                },
            }),
            { global: { plugins: [router] } },
        );
        return { api, router };
    }

    it('reads the active tab from the query and follows navigation', async () => {
        const { api, router } = await mountAt('/partners/7?tab=sites', none);
        expect(api.active.value).toBe('sites');
        await router.push('/partners/7?tab=structure');
        expect(api.active.value).toBe('structure');
        await router.push('/partners/7');
        expect(api.active.value).toBe('overview');
    });

    it('ignores a tab the rights hide', async () => {
        const { api } = await mountAt('/partners/7?tab=finance', none);
        expect(api.active.value).toBe('overview');
    });

    it('links the overview without a query and the others with it', async () => {
        const { api } = await mountAt('/partners/7', all);
        expect(api.linkFor('overview')).toEqual({ path: '/partners/7', query: {} });
        expect(api.linkFor('history')).toEqual({ path: '/partners/7', query: { tab: 'history' } });
    });
});

describe('partners catalogue', () => {
    it('has the same keys in en and ru', () => {
        expect(keys(ruPartners).sort()).toEqual(keys(enPartners).sort());
    });
});
