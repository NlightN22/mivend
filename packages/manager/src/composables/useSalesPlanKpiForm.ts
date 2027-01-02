import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import {
    createKpi,
    draftOf,
    updateKpi,
    type KpiDraft,
    type SalesPlanKpi,
} from '../api/salesPlanKpis';
import {
    fetchSliceSetOptions,
    SLICE_DIMENSIONS,
    type SalesSliceDimension,
    type SliceSetOption,
} from '../api/salesSlices';
import { AdminApiError } from '../api/client';
import { parseMajorToMinor } from '../utils/salesPlanAmounts';
import { COUNT_UNIT } from '../utils/salesPlanCount';
import { monthRangeError, type MonthRangeError } from '../utils/salesMonths';

export type KpiFieldError = 'nameRequired' | 'badThreshold' | 'factSourceRequired';

export interface SalesPlanKpiForm {
    draft: Ref<KpiDraft>;
    editing: boolean;
    setsByDimension: ComputedRef<Record<SalesSliceDimension, SliceSetOption[]>>;
    setsFailed: Ref<boolean>;
    chosen: (dimension: SalesSliceDimension) => string;
    choose: (dimension: SalesSliceDimension, setCode: string) => void;
    errors: ComputedRef<{
        name: KpiFieldError | null;
        threshold: KpiFieldError | null;
        factSource: KpiFieldError | null;
        range: MonthRangeError | null;
    }>;
    submitting: Ref<boolean>;
    failed: Ref<boolean>;
    failureCode: Ref<string | null>;
    submit: () => Promise<SalesPlanKpi | null>;
}

const BLANK: KpiDraft = {
    code: '',
    name: '',
    unit: 'money',
    additive: true,
    factSource: '',
    threshold: '',
    countingUnit: 'partner',
    setCodes: [],
    validFromMonth: '',
    validToMonth: '',
};

const needsFactSource = (draft: KpiDraft): boolean =>
    draft.unit === 'money' && draft.factSource === '';

const badThreshold = (draft: KpiDraft): boolean =>
    draft.unit === COUNT_UNIT &&
    draft.threshold.trim() !== '' &&
    !parseMajorToMinor(draft.threshold);

// Create or edit one KPI; an edit keeps the code and the server bumps the definition version.
export function useSalesPlanKpiForm(source: SalesPlanKpi | null): SalesPlanKpiForm {
    const draft = ref<KpiDraft>(source ? draftOf(source) : { ...BLANK, setCodes: [] });
    const sets = ref<SliceSetOption[]>([]);
    const setsFailed = ref(false);
    const submitting = ref(false);
    const failed = ref(false);
    const failureCode = ref<string | null>(null);
    const attempted = ref(false);

    onMounted(() => {
        fetchSliceSetOptions()
            .then(list => {
                sets.value = list;
            })
            .catch(e => {
                console.warn('[plan-kpis] could not load the slice sets:', e);
                setsFailed.value = true;
            });
    });

    const setsByDimension = computed(() => {
        const out = {} as Record<SalesSliceDimension, SliceSetOption[]>;
        for (const dimension of SLICE_DIMENSIONS) {
            out[dimension] = sets.value.filter(
                s => s.dimension === dimension && s.status === 'approved',
            );
        }
        return out;
    });
    const chosen = (dimension: SalesSliceDimension): string =>
        draft.value.setCodes.find(code =>
            sets.value.some(s => s.code === code && s.dimension === dimension),
        ) ?? '';
    // One set per dimension: choosing replaces the earlier choice of that dimension.
    function choose(dimension: SalesSliceDimension, setCode: string): void {
        const others = draft.value.setCodes.filter(
            code => !sets.value.some(s => s.code === code && s.dimension === dimension),
        );
        draft.value.setCodes = setCode ? [...others, setCode] : others;
    }

    const errors = computed(() => ({
        name: attempted.value && draft.value.name.trim() === '' ? ('nameRequired' as const) : null,
        threshold: attempted.value && badThreshold(draft.value) ? ('badThreshold' as const) : null,
        factSource:
            attempted.value && needsFactSource(draft.value)
                ? ('factSourceRequired' as const)
                : null,
        range:
            attempted.value || draft.value.validFromMonth || draft.value.validToMonth
                ? monthRangeError(draft.value.validFromMonth, draft.value.validToMonth, false)
                : null,
    }));

    async function submit(): Promise<SalesPlanKpi | null> {
        attempted.value = true;
        failed.value = false;
        failureCode.value = null;
        const e = errors.value;
        if (e.name || e.threshold || e.factSource || e.range) return null;
        submitting.value = true;
        try {
            return source ? await updateKpi(draft.value) : await createKpi(draft.value);
        } catch (err) {
            console.warn('[plan-kpis] could not save the KPI:', err);
            failed.value = true;
            failureCode.value = err instanceof AdminApiError ? (err.code ?? null) : null;
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return {
        draft,
        editing: source !== null,
        setsByDimension,
        setsFailed,
        chosen,
        choose,
        errors,
        submitting,
        failed,
        failureCode,
        submit,
    };
}
