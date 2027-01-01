// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const api = vi.hoisted(() => ({
    fetchCompanyAssignments: vi.fn(),
    saveCompanyAssignments: vi.fn(),
    fetchSalesPlanLines: vi.fn(),
    fetchTerritories: vi.fn(),
}));
vi.mock('../../api/salesPlanAssignments', () => ({
    fetchCompanyAssignments: api.fetchCompanyAssignments,
    saveCompanyAssignments: api.saveCompanyAssignments,
}));
vi.mock('../../api/salesPlans', () => ({
    fetchSalesPlanLines: api.fetchSalesPlanLines,
    SALES_PLAN_LINES_PAGE: 100,
}));
vi.mock('../../api/territoriesList', () => ({ fetchTerritories: api.fetchTerritories }));

import { i18n, setLocale } from '../../i18n';
import SalesPlanAssignments from '../../components/sales-plans/SalesPlanAssignments.vue';

const kpi = (code: string, unit: string, additive: boolean): object => ({
    code,
    name: code,
    unit,
    additive,
    count: unit === 'count' ? { countingUnit: 'partner' } : null,
});
const cell = (territoryId: string, metric: string, amount: number): object => ({
    versionId: '1',
    territoryId,
    territoryName: `T${territoryId}`,
    metric,
    amount,
});

const mountTable = async (): Promise<ReturnType<typeof mount>> => {
    await setLocale('en');
    api.fetchTerritories.mockResolvedValue({
        totalItems: 2,
        items: [
            { id: '1', name: 'North', headName: 'Ann' },
            { id: '2', name: 'South', headName: null },
        ],
    });
    api.fetchCompanyAssignments.mockResolvedValue([
        cell('1', 'weight', 2500),
        cell('2', 'weight', 1500),
        cell('1', 'base', 12),
    ]);
    api.fetchSalesPlanLines.mockImplementation(async (_v: string, metric: string) =>
        metric === 'weight' ? [{ amount: 10_000 }] : [{ amount: 100_000 }],
    );
    const wrapper = mount(SalesPlanAssignments, {
        props: {
            versionId: '1',
            month: '2027-03',
            editable: true,
            approved: false,
            kpis: [
                kpi('turnover', 'money', true),
                kpi('weight', 'weight_kg', true),
                kpi('base', 'count', false),
                kpi('ratio', 'money', false),
            ] as never,
        },
        global: { plugins: [i18n] },
    });
    await flushPromises();
    return wrapper;
};

describe('company assignment table by KPI unit', () => {
    it('has a column for each summable KPI and none for a ratio', async () => {
        const wrapper = await mountTable();
        const heads = wrapper.findAll('thead th').map(th => th.text());
        expect(heads.slice(2)).toHaveLength(3);
        expect(heads.join(' ')).not.toContain('ratio');
    });

    it('types a weight in kilograms and a count in partners, each cell in its own unit', async () => {
        const wrapper = await mountTable();
        const units = wrapper
            .findAll('tbody tr')[0]
            .findAll('.unit-input__unit')
            .map(u => u.text());
        expect(units[1]).toBe('kg');
        expect(units[2]).toBe('partners');
        const inputs = wrapper
            .findAll('tbody tr')[0]
            .findAll('input')
            .map(i => i.element.value);
        expect(inputs[1]).toBe('2.500');
        expect(inputs[2]).toBe('12');
    });

    it('shows assigned and remainder for weight and for a count', async () => {
        const wrapper = await mountTable();
        const [assigned, rest] = wrapper
            .findAll('tfoot tr')
            .map(tr => tr.findAll('td').map(td => td.text()));
        expect(assigned[1]).toContain('4');
        expect(rest[1]).toContain('6');
        expect(assigned[2]).toContain('12');
        expect(rest[2]).toContain('88');
    });
});
