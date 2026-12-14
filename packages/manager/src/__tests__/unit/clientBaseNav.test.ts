// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { clientBaseNavItems } from '../../composables/clientBaseNavItems';
import { useNavItems } from '../../composables/useNavItems';
import { router } from '../../router';
import enShell from '../../i18n/en/shell';
import ruShell from '../../i18n/ru/shell';
import enSites from '../../i18n/en/sites';
import ruSites from '../../i18n/ru/sites';

const granted = new Set<string>();
vi.mock('../../stores/auth', () => ({
    useAuthStore: () => ({ hasPermission: (p: string) => granted.has(p) }),
}));

const keys = (value: unknown, prefix = ''): string[] =>
    Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
        typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
    );
const only = (...rights: string[]): string[] =>
    clientBaseNavItems(
        p => rights.includes(p),
        k => k,
    ).map(i => i.key);

describe('client base navigation', () => {
    it('lists the children in the working order, each behind its own right', () => {
        expect(only()).toEqual([]);
        expect(only('ReadPartners', 'ReadCustomer')).toEqual(['partners', 'sites', 'dataQuality']);
        expect(only('ReadCustomer')).toEqual([]);
        expect(only('ReadCounterpartyRegistry')).toEqual(['customers']);
        expect(only('ReadPartners', 'ReadCounterpartyRegistry')).toEqual([
            'partners',
            'customers',
            'sites',
            'dataQuality',
        ]);
        expect(only('ReadPartners')).toEqual(['partners', 'sites', 'dataQuality']);
    });

    it('is one expandable group without a path, absent without any right', () => {
        granted.clear();
        expect(useNavItems(ref(0)).menuItems.value.map(i => i.label)).not.toContain('Client base');
        granted.add('ReadPartners');
        const group = useNavItems(ref(0)).menuItems.value.find(i => i.label === 'Client base')!;
        expect(group.path).toBeUndefined();
        expect(group.children?.map(c => c.label)).toEqual(['Partners', 'Sites', 'Data quality']);
        expect(
            useNavItems(ref(0)).menuItems.value.filter(i => i.label === 'Counterparties'),
        ).toEqual([]);
    });

    it('keeps the old links working through redirects', () => {
        expect(router.resolve('/sites').name).toBe('sites');
        expect(router.resolve('/customers').name).toBe('customers');
        const redirect = (path: string): unknown =>
            router.getRoutes().find(r => r.path === path)?.redirect;
        expect(redirect('/partners/sync')).toBe('/settings/partner-sync');
        expect(redirect('/partners/site-defects')).toEqual({
            path: '/partners/defects',
            query: { tab: 'sites' },
        });
    });

    it('has the same keys in both languages', () => {
        expect(keys(ruSites).sort()).toEqual(keys(enSites).sort());
        expect(keys(ruShell).sort()).toEqual(keys(enShell).sort());
    });
});
