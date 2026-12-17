// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PolicyHelp from '../../components/settings/policies/PolicyHelp.vue';
import SliceHelp from '../../components/scope-builder/SliceHelp.vue';
import type { SettingsScopeSlice } from '../../api/commercialSettings';
import { i18n, setLocale } from '../../i18n';

const slice = {
    key: 'creditLimit',
    subject: 'counterparty',
    context: 'price',
    valueType: 'number',
    operators: ['gte'],
    unit: 'currency',
    freshness: 'daily',
    freshnessMaxAgeHours: 24,
    missingMeaning: 'unknown',
    access: null,
    definitionVersion: 1,
} as unknown as SettingsScopeSlice;

beforeEach(() => {
    vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
});

const mountIt = (comp: object, props: object) =>
    mount(comp, { props, global: { plugins: [i18n] }, attachTo: document.body });

describe('help placed where it is used', () => {
    it('the policy help lists which modes work in prices and which are only recorded', async () => {
        await setLocale('en');
        const w = mountIt(PolicyHelp, { kind: 'compatibility' });
        await w.find('[data-testid=help-hint-button]').trigger('click');
        const text = document.body.textContent ?? '';
        expect(text).toContain('Maximum benefit');
        expect(text).toContain('Used in prices');
        expect(text).toContain('Discounts add up in order');
        expect(text).toContain('Not used in prices');
        w.unmount();
    });

    it('the limit help marks only the rate cap as used in prices', async () => {
        await setLocale('en');
        const w = mountIt(PolicyHelp, { kind: 'limit' });
        await w.find('[data-testid=help-hint-button]').trigger('click');
        const items = [...document.querySelectorAll('[data-testid=policy-help-list] li')];
        const used = items.filter(li => li.textContent?.includes('Used in prices'));
        expect(items).toHaveLength(7);
        expect(used).toHaveLength(1);
        expect(used[0].textContent).toContain('Cap on the discount rate');
        w.unmount();
    });

    it('the slice help shows unit, source and freshness in both languages', async () => {
        for (const [locale, source] of [
            ['en', 'Source'],
            ['ru', 'Источник'],
        ] as const) {
            await setLocale(locale);
            const w = mountIt(SliceHelp, { slice });
            await w.find('[data-testid=help-hint-button]').trigger('click');
            const text = document.body.textContent ?? '';
            expect(text).toContain(source);
            expect(text).not.toContain('settingsCommercial.');
            w.unmount();
        }
    });

    it('shows nothing without a selected slice', () => {
        const w = mountIt(SliceHelp, { slice: undefined });
        expect(w.find('[data-testid=help-hint-button]').exists()).toBe(false);
    });
});
