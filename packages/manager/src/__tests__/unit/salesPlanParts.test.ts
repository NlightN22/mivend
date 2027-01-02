// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { i18n, setLocale } from '../../i18n';
import SalesPlanParts from '../../components/sales-plans/SalesPlanParts.vue';
import type { SalesPlanPart } from '../../api/salesPlans';
import type { VersionKpi } from '../../api/salesPlanKpis';

const kpis = [
    { code: 'weight', name: 'Weight', unit: 'weight_kg' },
    { code: 'turnover', name: 'Turnover', unit: 'money' },
] as unknown as VersionKpi[];
const part = (metric: string, blockedReason: string | null): SalesPlanPart =>
    ({
        anchorLineId: metric,
        kind: 'manager',
        anchorName: 'Manager',
        metric,
        number: null,
        revision: 0,
        status: 'draft',
        canSubmit: false,
        blockedReason,
        topLevel: false,
    }) as unknown as SalesPlanPart;

const mountParts = (errorKey: string | null = null): VueWrapper =>
    mount(SalesPlanParts, {
        props: {
            parts: [part('weight', 'NO_TOTAL'), part('turnover', 'NO_TOTAL')],
            kpis,
            failed: false,
            busy: false,
            errorKey,
        },
        global: { plugins: [i18n] },
    });

describe('SalesPlanParts', () => {
    beforeEach(() => {
        setLocale('en');
        setActivePinia(createPinia());
    });

    it('names the KPI and its unit on each row and keeps one reason with a disabled send', () => {
        const rows = mountParts().findAll('li');
        expect(rows[0].text()).toContain('Weight, kg');
        expect(rows[1].text()).toContain('Turnover');
        for (const row of rows) {
            expect(row.find('button').attributes('disabled')).toBeDefined();
            expect(row.findAll('p')).toHaveLength(1);
        }
    });

    it('shows the refusal of a submit next to the parts', () => {
        const wrapper = mountParts('salesAllocation.blocked.message');
        expect(wrapper.text()).toContain('Allocate the remainder');
    });
});
