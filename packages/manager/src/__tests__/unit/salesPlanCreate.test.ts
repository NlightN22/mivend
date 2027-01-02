// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { AdminApiError } from '../../api/client';
import { periodError, presetPeriod } from '../../utils/salesPlanPeriod';

const api = vi.hoisted(() => ({
    fetchCreatableDepartments: vi.fn(),
    createSalesPlan: vi.fn(),
}));
const kpiApi = vi.hoisted(() => ({ fetchKpis: vi.fn() }));
const modelApi = vi.hoisted(() => ({ fetchPlanningModels: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock('../../api/salesPlanCreate', () => api);
vi.mock('../../api/salesPlanKpis', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/salesPlanKpis')>()),
    fetchKpis: kpiApi.fetchKpis,
}));
vi.mock('../../api/planningModels', () => modelApi);
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));

import { useCreateSalesPlan, type CreateSalesPlanForm } from '../../composables/useCreateSalesPlan';

function mountForm(now = new Date(2026, 10, 29)): CreateSalesPlanForm {
    let form!: CreateSalesPlanForm;
    createApp(
        defineComponent({
            setup() {
                form = useCreateSalesPlan(now);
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

describe('plan periods', () => {
    it('builds month, quarter and year periods in whole calendar days', () => {
        expect(presetPeriod('month', 2028, 2)).toEqual({ start: '2028-02-01', end: '2028-02-29' });
        expect(presetPeriod('quarter', 2026, 4)).toEqual({
            start: '2026-10-01',
            end: '2026-12-31',
        });
        expect(presetPeriod('year', 2026, 1)).toEqual({ start: '2026-01-01', end: '2026-12-31' });
        expect(presetPeriod('custom', 2026, 1)).toBeNull();
    });

    it('names the first problem of a period', () => {
        expect(periodError(null)).toBe('required');
        expect(periodError({ start: '2026-01-01', end: '' })).toBe('required');
        expect(periodError({ start: '2026-02-01', end: '2026-01-01' })).toBe('endBeforeStart');
        expect(periodError({ start: '2026-01-01', end: '2027-06-01' })).toBe('tooLong');
        expect(periodError({ start: '2026-01-01', end: '2026-12-31' }, 1999)).toBe('badYear');
        expect(periodError({ start: '2026-01-01', end: '2026-12-31' }, 2026)).toBeNull();
    });
});

describe('create sales plan form', () => {
    const kpi = (
        code: string,
        validFrom: string | null = null,
        validTo: string | null = null,
    ): object => ({
        code,
        name: code,
        validFrom,
        validTo,
        active: true,
    });

    beforeEach(() => {
        kpiApi.fetchKpis
            .mockReset()
            .mockResolvedValue([kpi('turnover'), kpi('old', null, '2026-01-31T00:00:00.000Z')]);
        push.mockReset();
        modelApi.fetchPlanningModels.mockReset().mockResolvedValue([
            { id: '1', name: 'Territory plan', system: true },
            { id: '2', name: 'Own', system: false },
        ]);
        api.fetchCreatableDepartments
            .mockReset()
            .mockResolvedValue([
                { erpId: 'd1', name: 'Sales', planExists: false, existingPlanId: null },
            ]);
        api.createSalesPlan.mockReset().mockResolvedValue({ id: '7', number: '1000000007' });
    });

    it('starts on the current month with the sales basis and loads the departments', async () => {
        const form = mountForm();
        await settle();
        expect(form.period.value).toEqual({ start: '2026-11-01', end: '2026-11-30' });
        expect(form.departments.value).toEqual([
            { erpId: 'd1', name: 'Sales', planExists: false, existingPlanId: null },
        ]);
        expect(api.fetchCreatableDepartments).toHaveBeenCalledWith({
            start: '2026-11-01',
            end: '2026-11-30',
        });
    });

    it('does not send without a department and asks for it on the control', async () => {
        const form = mountForm();
        await settle();
        await form.submit();
        expect(api.createSalesPlan).not.toHaveBeenCalled();
        expect(form.departmentError.value).toBe(true);
    });

    it('blocks a department that already has a plan for the period and shows it', async () => {
        api.fetchCreatableDepartments.mockResolvedValue([
            { erpId: 'd1', name: 'Sales', planExists: true, existingPlanId: '3' },
        ]);
        const form = mountForm();
        await settle();
        form.departmentId.value = 'd1';
        await settle();
        expect(form.existing.value).toEqual({ id: '3' });
        await form.submit();
        expect(api.createSalesPlan).not.toHaveBeenCalled();
    });

    it('asks the server again for the new period when it changes', async () => {
        const form = mountForm();
        await settle();
        form.index.value = '12';
        await settle();
        expect(api.fetchCreatableDepartments).toHaveBeenLastCalledWith({
            start: '2026-12-01',
            end: '2026-12-31',
        });
    });

    it('validates custom dates and sends the plan, then opens its card', async () => {
        const form = mountForm();
        await settle();
        form.departmentId.value = 'd1';
        form.preset.value = 'custom';
        form.from.value = '2026-12-31';
        form.to.value = '2026-12-01';
        await settle();
        expect(form.periodProblem.value).toBe('endBeforeStart');
        await form.submit();
        expect(api.createSalesPlan).not.toHaveBeenCalled();

        form.to.value = '2027-01-31';
        form.kpiCodes.value = ['turnover'];
        await settle();
        await form.submit();
        expect(api.createSalesPlan).toHaveBeenCalledWith(
            'd1',
            { start: '2026-12-31', end: '2027-01-31' },
            'sales',
            ['turnover'],
            { modelId: '1' },
        );
        expect(push).toHaveBeenCalledWith('/sales-plans/7');
    });

    it('offers the active territory models, starts on the system one and sends the chosen one', async () => {
        const form = mountForm();
        await settle();
        expect(modelApi.fetchPlanningModels).toHaveBeenCalledWith({
            kindCode: 'territory',
            active: true,
        });
        expect(form.models.value.map(m => m.id)).toEqual(['1', '2']);
        expect(form.modelId.value).toBe('1');
        form.departmentId.value = 'd1';
        form.kpiCodes.value = ['turnover'];
        form.modelId.value = '2';
        await form.submit();
        expect(api.createSalesPlan.mock.calls[0][4]).toEqual({ modelId: '2' });
    });

    it('still creates the plan, on the system model, when the models cannot be loaded', async () => {
        modelApi.fetchPlanningModels.mockRejectedValue(new Error('down'));
        const form = mountForm();
        await settle();
        expect(form.modelsFailed.value).toBe(true);
        form.departmentId.value = 'd1';
        form.kpiCodes.value = ['turnover'];
        await form.submit();
        expect(api.createSalesPlan.mock.calls[0][4]).toEqual({});
    });

    it('keeps the form and says so when the server refuses', async () => {
        api.createSalesPlan.mockRejectedValue(new Error('no'));
        const form = mountForm();
        await settle();
        form.departmentId.value = 'd1';
        form.kpiCodes.value = ['turnover'];
        await settle();
        await form.submit();
        expect(form.submitFailed.value).toBe(true);
        expect(form.submitReason.value).toEqual({ text: 'no' });
        expect(form.submitting.value).toBe(false);
        expect(push).not.toHaveBeenCalled();
    });

    it('names the plan that already holds the period of a territory', async () => {
        api.createSalesPlan.mockRejectedValue(
            new AdminApiError('x', {
                code: 'SALES_PLAN_PERIOD_OVERLAP',
                planId: '5',
                planNumber: '0010000005',
                periodStart: '2026-10-01',
                periodEnd: '2026-12-31',
            }),
        );
        const form = mountForm();
        await settle();
        form.departmentId.value = 'd1';
        form.kpiCodes.value = ['turnover'];
        await settle();
        await form.submit();
        expect(form.overlap.value).toMatchObject({ planId: '5', planNumber: '0010000005' });
        expect(form.submitFailed.value).toBe(false);
        form.index.value = '1';
        await settle();
        expect(form.overlap.value).toBeNull();
    });

    it('offers only the KPIs valid in the period, needs at least one, and drops one that stops being valid', async () => {
        const form = mountForm();
        await settle();
        expect(form.kpis.value.map(k => k.code)).toEqual(['turnover']);

        form.departmentId.value = 'd1';
        await form.submit();
        expect(api.createSalesPlan).not.toHaveBeenCalled();
        expect(form.kpiError.value).toBe(true);

        form.kpiCodes.value = ['turnover'];
        form.preset.value = 'custom';
        form.from.value = '2025-12-01';
        form.to.value = '2025-12-31';
        await settle();
        expect(form.kpis.value.map(k => k.code)).toEqual(['turnover', 'old']);
        form.from.value = '2026-12-01';
        form.to.value = '2026-12-31';
        await settle();
        expect(form.kpis.value.map(k => k.code)).toEqual(['turnover']);
    });
});

describe('create plan refusal text', () => {
    it('maps a known server refusal to a translated text and passes an unknown one as it came', async () => {
        const { planErrorReason } = await import('../../utils/salesPlanError');
        expect(planErrorReason(new Error('The model already has a plan for this month'))).toEqual({
            key: 'salesPlans.create.errors.modelHasPlan',
        });
        expect(planErrorReason(new Error('Something specific'))).toEqual({
            text: 'Something specific',
        });
        expect(planErrorReason('boom')).toBeNull();
    });
});
