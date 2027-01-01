// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';

const api = vi.hoisted(() => ({ createCompanyPlan: vi.fn() }));
const subjects = vi.hoisted(() => ({ searchSubjects: vi.fn() }));
const kpiApi = vi.hoisted(() => ({ fetchKpis: vi.fn() }));
const modelApi = vi.hoisted(() => ({ fetchPlanningModels: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock('../../api/salesPlanCreate', () => api);
vi.mock('../../api/salesPlanChildren', () => subjects);
vi.mock('../../api/salesPlanKpis', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlanKpis')>()),
    fetchKpis: kpiApi.fetchKpis,
}));
vi.mock('../../api/planningModels', () => modelApi);
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));

import {
    ALL_COMPANIES,
    amountKey,
    useCreateCompanyPlan,
    type CompanyPlanForm,
} from '../../composables/useCreateCompanyPlan';

function mountForm(): CompanyPlanForm {
    let form!: CompanyPlanForm;
    createApp(
        defineComponent({
            setup() {
                form = useCreateCompanyPlan(new Date(2026, 11, 31));
                return () => h('div');
            },
        }),
    ).mount(document.createElement('div'));
    return form;
}
const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i += 1) await nextTick();
    await new Promise(resolve => setTimeout(resolve, 0));
};
const kpi = (code: string, unit: string, additive = true): object => ({
    code,
    name: code,
    unit,
    additive,
    validFrom: null,
    validTo: null,
    active: true,
});

describe('create company plan form', () => {
    beforeEach(() => {
        api.createCompanyPlan.mockReset().mockResolvedValue({ id: '9', number: '1000000009' });
        push.mockReset();
        subjects.searchSubjects.mockReset().mockResolvedValue([{ subjectId: 'c1', name: 'Co' }]);
        kpiApi.fetchKpis
            .mockReset()
            .mockResolvedValue([
                kpi('turnover', 'money'),
                kpi('weight', 'weight_kg'),
                kpi('partners', 'count', false),
                kpi('ratio', 'money', false),
            ]);
        modelApi.fetchPlanningModels
            .mockReset()
            .mockResolvedValue([{ id: '5', name: 'Financial', system: true }]);
    });

    it('plans the whole company by default: one all-companies line per KPI', async () => {
        const form = mountForm();
        await settle();
        form.kpiCodes.value = ['turnover'];
        form.allAmounts.value.turnover = '10';
        await form.submit();
        expect(api.createCompanyPlan.mock.calls[0][4]).toEqual([
            { companyErpId: ALL_COMPANIES, metric: 'turnover', amount: 1000 },
        ]);
    });

    it('offers every summable KPI, for the current month, and sends minor units on the sales basis', async () => {
        const form = mountForm();
        await settle();
        form.byCompany.value = true;
        form.addCompany({ subjectId: 'c1', name: 'Co' });
        expect(form.kpis.value.map(k => k.code)).toEqual(['turnover', 'weight', 'partners']);
        expect(form.period.value).toEqual({ start: '2026-12-01', end: '2026-12-31' });
        form.kpiCodes.value = ['turnover'];
        form.amounts.value[amountKey('c1', 'turnover')] = '1 500 000,50';
        await form.submit();
        expect(api.createCompanyPlan).toHaveBeenCalledWith(
            { start: '2026-12-01', end: '2026-12-31' },
            'sales',
            ['turnover'],
            '5',
            [{ companyErpId: 'c1', metric: 'turnover', amount: 150000050 }],
        );
        expect(push).toHaveBeenCalledWith('/sales-plans/9');
    });

    it('types weight in kilograms and sends the company figure of a count of partners as a whole number', async () => {
        const form = mountForm();
        await settle();
        form.kpiCodes.value = ['weight', 'partners'];
        form.allAmounts.value.weight = '1 250,5';
        form.allAmounts.value.partners = '40';
        await form.submit();
        expect(api.createCompanyPlan.mock.calls[0][4]).toEqual([
            { companyErpId: ALL_COMPANIES, metric: 'weight', amount: 1250500 },
            { companyErpId: ALL_COMPANIES, metric: 'partners', amount: 40 },
        ]);
    });

    it('sends a count alone as one company line and refuses a decimal count', async () => {
        const form = mountForm();
        await settle();
        form.kpiCodes.value = ['partners'];
        form.allAmounts.value.partners = '40,5';
        await form.submit();
        expect(form.badAmount.value).toBe(true);
        expect(api.createCompanyPlan).not.toHaveBeenCalled();
        form.allAmounts.value.partners = '40';
        await form.submit();
        expect(api.createCompanyPlan.mock.calls[0][4]).toEqual([
            { companyErpId: ALL_COMPANIES, metric: 'partners', amount: 40 },
        ]);
    });

    it('refuses a weight with four decimals', async () => {
        const form = mountForm();
        await settle();
        form.kpiCodes.value = ['weight'];
        form.allAmounts.value.weight = '1,2345';
        await form.submit();
        expect(form.badAmount.value).toBe(true);
        expect(api.createCompanyPlan).not.toHaveBeenCalled();
    });

    it('sends nothing without a KPI, without an amount or with a bad amount', async () => {
        const form = mountForm();
        await settle();
        form.byCompany.value = true;
        form.addCompany({ subjectId: 'c1', name: 'Co' });
        await form.submit();
        expect(form.kpiError.value).toBe(true);
        form.kpiCodes.value = ['turnover'];
        await form.submit();
        expect(form.linesError.value).toBe(true);
        form.amounts.value[amountKey('c1', 'turnover')] = 'abc';
        await form.submit();
        expect(form.badAmount.value).toBe(true);
        expect(api.createCompanyPlan).not.toHaveBeenCalled();
    });

    it('reports a missing financial model and a refused create', async () => {
        modelApi.fetchPlanningModels.mockResolvedValue([]);
        const missing = mountForm();
        await settle();
        expect(missing.noModel.value).toBe(true);

        modelApi.fetchPlanningModels.mockResolvedValue([{ id: '5', name: 'F', system: true }]);
        api.createCompanyPlan.mockRejectedValue(new Error('Forbidden'));
        const form = mountForm();
        await settle();
        form.byCompany.value = true;
        form.addCompany({ subjectId: 'c1', name: 'Co' });
        form.kpiCodes.value = ['turnover'];
        form.amounts.value[amountKey('c1', 'turnover')] = '10';
        await form.submit();
        expect(form.submitFailed.value).toBe(true);
        expect(push).not.toHaveBeenCalled();
    });
});
