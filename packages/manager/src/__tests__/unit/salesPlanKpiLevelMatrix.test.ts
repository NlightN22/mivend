// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const kpiApi = vi.hoisted(() => ({ fetchKpis: vi.fn() }));
vi.mock('../../api/salesPlanCreate', () => ({}));
vi.mock('../../api/salesPlanChildren', () => ({ searchSubjects: vi.fn(async () => []) }));
vi.mock('../../api/salesPlanKpis', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlanKpis')>()),
    fetchKpis: kpiApi.fetchKpis,
}));
vi.mock('../../api/planningModels', () => ({ fetchPlanningModels: vi.fn(async () => []) }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { KPI_UNITS } from '../../api/salesPlanKpis';
import { useCreateCompanyPlan } from '../../composables/useCreateCompanyPlan';
import { useCreateSalesPlan } from '../../composables/useCreateSalesPlan';
import { isSummableKpi, kpiUnitSuffix, parseKpiAmount } from '../../utils/salesPlanKpiAmount';

// Update the planning-kpi-levels skill table together with this one: a KPI kind x form cell is data.
const kpi = (code: string, unit: string, additive: boolean): object => ({
    code,
    name: code,
    unit,
    additive,
    validFrom: null,
    validTo: null,
    active: true,
    count: unit === 'count' ? { countingUnit: 'partner' } : null,
});
const ALL = [
    kpi('money', 'money', true),
    kpi('gross-profit', 'money', true),
    kpi('weight_kg', 'weight_kg', true),
    kpi('count', 'count', false),
    kpi('ratio', 'money', false),
];

// Offered in the form; the department form hides count and weight because it has no territory (not in the skill table).
const FORMS = {
    company: ['money', 'gross-profit', 'weight_kg', 'count'],
    territory: ['money', 'gross-profit', 'weight_kg', 'count', 'ratio'],
    department: ['money', 'gross-profit', 'ratio'],
};

const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};
const codesOf = async (
    use: () => { kpis: { value: Array<{ code: string }> } },
): Promise<string[]> => {
    kpiApi.fetchKpis.mockReset().mockResolvedValue(ALL);
    let form!: ReturnType<typeof use>;
    createApp(
        defineComponent({
            setup() {
                form = use();
                return () => h('div');
            },
        }),
    ).mount(document.createElement('div'));
    await settle();
    return form.kpis.value.map(k => k.code);
};

describe('KPI kind x form matrix', () => {
    const now = new Date(2026, 11, 31);
    it('lists the KPIs each create form offers', async () => {
        expect(await codesOf(() => useCreateCompanyPlan(now))).toEqual(FORMS.company);
        expect(await codesOf(() => useCreateSalesPlan(now, '7'))).toEqual(FORMS.territory);
        expect(await codesOf(() => useCreateSalesPlan(now, null))).toEqual(FORMS.department);
    });

    it('sums up the hierarchy the additive KPIs and the counts, never a ratio', () => {
        const summable = ALL.filter(k => isSummableKpi(k as never)).map(
            k => (k as { code: string }).code,
        );
        expect(summable).toEqual(['money', 'gross-profit', 'weight_kg', 'count']);
    });

    it('has a typed unit, a suffix and a parser for every KPI unit of the code base', () => {
        const labels = { currency: 'cur', kg: 'kg', partners: 'pcs', points: 'pts' };
        const sample: Record<string, [string, string, number]> = {
            money: ['1,5', 'cur', 150],
            weight_kg: ['1,5', 'kg', 1500],
            count: ['12', 'pcs', 12],
        };
        expect(Object.keys(sample).sort()).toEqual([...KPI_UNITS].sort());
        for (const unit of KPI_UNITS) {
            const k = {
                unit,
                additive: true,
                count: unit === 'count' ? { countingUnit: 'partner' } : null,
            };
            const [text, suffix, stored] = sample[unit];
            expect(kpiUnitSuffix(k, labels)).toBe(suffix);
            expect(parseKpiAmount(k, text)).toBe(stored);
        }
    });
});
