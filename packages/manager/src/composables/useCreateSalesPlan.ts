import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    createSalesPlan,
    fetchCreatableDepartments,
    type CreatableDepartment,
} from '../api/salesPlanCreate';
import { fetchPlanningModels, type PlanningModel } from '../api/planningModels';
import { fetchKpis, kpiValidFor, type SalesPlanKpi } from '../api/salesPlanKpis';
import { salesPlanOverlap, type SalesPlanOverlap } from './salesPlanOverlap';
import { isCountKpi } from '../utils/salesPlanCount';
import { isWeightKpi } from '../utils/salesPlanWeight';
import {
    periodError,
    presetPeriod,
    type PeriodError,
    type PeriodPreset,
    type PlanPeriod,
} from '../utils/salesPlanPeriod';
import { planErrorReason, type PlanErrorReason } from '../utils/salesPlanError';

export interface CreateSalesPlanForm {
    departments: Ref<CreatableDepartment[]>;
    departmentsFailed: Ref<boolean>;
    departmentId: Ref<string>;
    preset: Ref<PeriodPreset>;
    year: Ref<string>;
    index: Ref<string>;
    from: Ref<string>;
    to: Ref<string>;
    kpis: ComputedRef<SalesPlanKpi[]>;
    kpiCodes: Ref<string[]>;
    kpisFailed: Ref<boolean>;
    // Active models of the territory kind; empty id = the system model.
    models: Ref<PlanningModel[]>;
    modelId: Ref<string>;
    modelsFailed: Ref<boolean>;
    // Count KPIs of the period left out because the plan has no territory.
    countHidden: ComputedRef<boolean>;
    kpiError: ComputedRef<boolean>;
    period: ComputedRef<PlanPeriod | null>;
    departmentError: ComputedRef<boolean>;
    periodProblem: ComputedRef<PeriodError | null>;
    existing: ComputedRef<{ id: string | null } | null>;
    submitting: Ref<boolean>;
    submitFailed: Ref<boolean>;
    submitReason: Ref<PlanErrorReason | null>;
    overlap: Ref<SalesPlanOverlap | null>;
    submit: () => Promise<void>;
}

// Errors show once the person has tried to send, or for the duplicate as soon as it is found.
// With a territory the department comes from it, so the person picks none.
export function useCreateSalesPlan(
    now: Date = new Date(),
    territoryId: string | null = null,
): CreateSalesPlanForm {
    const router = useRouter();
    const departments = ref<CreatableDepartment[]>([]);
    const departmentsFailed = ref(false);
    const departmentId = ref('');
    const preset = ref<PeriodPreset>('month');
    const year = ref(String(now.getFullYear()));
    const index = ref(String(now.getMonth() + 1));
    const from = ref('');
    const to = ref('');
    const allKpis = ref<SalesPlanKpi[]>([]);
    const kpiCodes = ref<string[]>([]);
    const kpisFailed = ref(false);
    const models = ref<PlanningModel[]>([]);
    const modelId = ref('');
    const modelsFailed = ref(false);
    const submitting = ref(false);
    const submitFailed = ref(false);
    const submitReason = ref<PlanErrorReason | null>(null);
    const overlap = ref<SalesPlanOverlap | null>(null);
    watch([preset, year, index, from, to], () => (overlap.value = null));
    const attempted = ref(false);

    // Switching the unit keeps the index inside its range.
    watch(preset, value => {
        const max = value === 'quarter' ? 4 : 12;
        if (Number(index.value) > max) index.value = '1';
    });

    const yearNumber = computed(() => Number(year.value));
    const period = computed<PlanPeriod | null>(() =>
        preset.value === 'custom'
            ? { start: from.value, end: to.value }
            : presetPeriod(preset.value, yearNumber.value, Number(index.value)),
    );
    const rawProblem = computed(() =>
        periodError(period.value, preset.value === 'custom' ? undefined : yearNumber.value),
    );
    const periodProblem = computed(() =>
        rawProblem.value && (attempted.value || preset.value !== 'custom' || from.value || to.value)
            ? rawProblem.value
            : null,
    );
    const departmentError = computed(
        () => territoryId === null && attempted.value && departmentId.value === '',
    );

    // The list is per period: the server marks the departments that already have a plan for it.
    const { run: loadDepartments } = useLatestRequest(
        async () => {
            if (!period.value || rawProblem.value) return null;
            try {
                return await fetchCreatableDepartments(period.value);
            } catch (e) {
                console.warn('[sales-plans] could not load the departments:', e);
                return undefined;
            }
        },
        list => {
            departmentsFailed.value = list === undefined;
            if (!list) return;
            departments.value = list;
            if (!departments.value.some(d => d.erpId === departmentId.value))
                departmentId.value = '';
        },
    );
    watch(period, () => void loadDepartments(), { deep: true, immediate: true });

    onMounted(() => {
        fetchPlanningModels({ kindCode: 'territory', active: true })
            .then(list => {
                models.value = list;
                modelId.value = list.find(m => m.system)?.id ?? '';
            })
            .catch(e => {
                console.warn('[sales-plans] could not load the planning models:', e);
                modelsFailed.value = true;
            });
        fetchKpis(false)
            .then(list => {
                allKpis.value = list;
            })
            .catch(e => {
                console.warn('[sales-plans] could not load the KPIs:', e);
                kpisFailed.value = true;
            });
    });
    // A plan can be measured only by the KPIs valid in its period; a choice that stops being valid is dropped.
    const inPeriod = computed(() =>
        period.value && !rawProblem.value
            ? allKpis.value.filter(k => kpiValidFor(k, period.value as PlanPeriod))
            : [],
    );
    const kpis = computed(() =>
        inPeriod.value.filter(k => territoryId !== null || !(isCountKpi(k) || isWeightKpi(k))),
    );
    const countHidden = computed(() => kpis.value.length < inPeriod.value.length);
    watch(kpis, list => {
        kpiCodes.value = kpiCodes.value.filter(code => list.some(k => k.code === code));
    });
    const kpiError = computed(() => attempted.value && kpiCodes.value.length === 0);

    const existing = computed(() => {
        if (territoryId !== null) return null;
        const row = departments.value.find(d => d.erpId === departmentId.value);
        if (!row?.planExists) return null;
        return { id: row.existingPlanId };
    });

    async function submit(): Promise<void> {
        attempted.value = true;
        submitFailed.value = false;
        submitReason.value = null;
        overlap.value = null;
        if (
            (territoryId === null && !departmentId.value) ||
            !period.value ||
            rawProblem.value ||
            existing.value ||
            kpiCodes.value.length === 0
        )
            return;
        submitting.value = true;
        try {
            const plan = await createSalesPlan(
                departmentId.value,
                period.value,
                'sales',
                kpiCodes.value,
                {
                    ...(territoryId === null ? {} : { territoryId }),
                    ...(modelId.value ? { modelId: modelId.value } : {}),
                },
            );
            await router.push(`/sales-plans/${plan.id}`);
        } catch (e) {
            console.warn('[sales-plans] could not create the plan:', e);
            overlap.value = salesPlanOverlap(e);
            submitFailed.value = overlap.value === null;
            if (overlap.value === null) submitReason.value = planErrorReason(e);
        } finally {
            submitting.value = false;
        }
    }

    return {
        departments,
        departmentsFailed,
        departmentId,
        preset,
        year,
        index,
        from,
        to,
        kpis,
        kpiCodes,
        kpisFailed,
        models,
        modelId,
        modelsFailed,
        countHidden,
        kpiError,
        period,
        departmentError,
        periodProblem,
        existing,
        submitting,
        submitFailed,
        submitReason,
        overlap,
        submit,
    };
}
