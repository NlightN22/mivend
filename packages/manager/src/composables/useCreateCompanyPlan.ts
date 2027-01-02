import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { useDebouncedSearch } from './useDebouncedSearch';
import { createCompanyPlan, type CompanyLine } from '../api/salesPlanCreate';
import { searchSubjects, type SubjectOption } from '../api/salesPlanChildren';
import { fetchKpis, kpiValidFor, type SalesPlanKpi } from '../api/salesPlanKpis';
import { fetchPlanningModels } from '../api/planningModels';
import { isSummableKpi, parseKpiAmount } from '../utils/salesPlanKpiAmount';
import { presetPeriod, type PlanPeriod } from '../utils/salesPlanPeriod';
import { planErrorReason, type PlanErrorReason } from '../utils/salesPlanError';

export interface CompanyPlanForm {
    year: Ref<string>;
    index: Ref<string>;
    kpis: ComputedRef<SalesPlanKpi[]>;
    kpiCodes: Ref<string[]>;
    // The companies the plan is for, picked by a search of the company directory (at most 20 answers a time).
    // Off by default: one figure per KPI for all organizations together.
    byCompany: Ref<boolean>;
    allAmounts: Ref<Record<string, string>>;
    companies: Ref<SubjectOption[]>;
    term: Ref<string>;
    matches: Ref<SubjectOption[]>;
    searching: Ref<boolean>;
    addCompany: (option: SubjectOption) => void;
    removeCompany: (subjectId: string) => void;
    // Typed amounts in the KPI unit by `${companyErpId}|${kpiCode}`.
    amounts: Ref<Record<string, string>>;
    period: ComputedRef<PlanPeriod | null>;
    loadFailed: Ref<boolean>;
    noModel: ComputedRef<boolean>;
    badAmount: ComputedRef<boolean>;
    kpiError: ComputedRef<boolean>;
    linesError: ComputedRef<boolean>;
    submitting: Ref<boolean>;
    submitFailed: Ref<boolean>;
    submitReason: Ref<PlanErrorReason | null>;
    submit: () => Promise<void>;
}

export const ALL_COMPANIES = 'all-companies';

export const amountKey = (companyErpId: string, code: string): string => `${companyErpId}|${code}`;

// A company plan covers one calendar month and holds one amount per company and KPI, typed in the KPI unit; all plans are by shipments.
export function useCreateCompanyPlan(now: Date = new Date()): CompanyPlanForm {
    const router = useRouter();
    const year = ref(String(now.getFullYear()));
    const index = ref(String(now.getMonth() + 1));
    const allKpis = ref<SalesPlanKpi[]>([]);
    const kpiCodes = ref<string[]>([]);
    const byCompany = ref(false);
    const allAmounts = ref<Record<string, string>>({});
    const companies = ref<SubjectOption[]>([]);
    const {
        term,
        results: matches,
        loading: searching,
    } = useDebouncedSearch(
        (value: string) => searchSubjects('company', value),
        [] as SubjectOption[],
    );
    const addCompany = (option: SubjectOption): void => {
        if (!companies.value.some(c => c.subjectId === option.subjectId)) {
            companies.value = [...companies.value, option];
        }
        term.value = '';
    };
    const removeCompany = (subjectId: string): void => {
        companies.value = companies.value.filter(c => c.subjectId !== subjectId);
    };
    const modelId = ref('');
    const amounts = ref<Record<string, string>>({});
    const loadFailed = ref(false);
    const loaded = ref(false);
    const attempted = ref(false);
    const submitting = ref(false);
    const submitFailed = ref(false);
    const submitReason = ref<PlanErrorReason | null>(null);

    const period = computed(() => {
        const y = Number(year.value);
        return Number.isInteger(y) && y >= 2000 && y <= 2100
            ? presetPeriod('month', y, Number(index.value))
            : null;
    });
    const kpis = computed(() =>
        period.value
            ? allKpis.value.filter(
                  k => isSummableKpi(k) && kpiValidFor(k, period.value as PlanPeriod),
              )
            : [],
    );
    const noModel = computed(() => loaded.value && modelId.value === '');

    onMounted(async () => {
        try {
            const [list, models] = await Promise.all([
                fetchKpis(false),
                fetchPlanningModels({ kindCode: 'financial', active: true }),
            ]);
            allKpis.value = list;
            modelId.value = models.find(m => m.system)?.id ?? models[0]?.id ?? '';
        } catch (e) {
            console.warn('[sales-plans] could not load the company plan form:', e);
            loadFailed.value = true;
        } finally {
            loaded.value = true;
        }
    });

    const kpiOf = (code: string): SalesPlanKpi | undefined =>
        allKpis.value.find(k => k.code === code);

    function lines(): CompanyLine[] | null {
        const out: CompanyLine[] = [];
        if (!byCompany.value) {
            for (const code of kpiCodes.value) {
                const text = (allAmounts.value[code] ?? '').trim();
                if (text === '') continue;
                const amount = parseKpiAmount(kpiOf(code) ?? { unit: 'money' }, text);
                if (amount === null || amount <= 0) return null;
                out.push({ companyErpId: ALL_COMPANIES, metric: code, amount });
            }
            return out;
        }
        for (const company of companies.value) {
            for (const code of kpiCodes.value) {
                const text = (amounts.value[amountKey(company.subjectId, code)] ?? '').trim();
                if (text === '') continue;
                const amount = parseKpiAmount(kpiOf(code) ?? { unit: 'money' }, text);
                if (amount === null || amount <= 0) return null;
                out.push({ companyErpId: company.subjectId, metric: code, amount });
            }
        }
        return out;
    }
    const badAmount = computed(() => attempted.value && lines() === null);
    const kpiError = computed(() => attempted.value && kpiCodes.value.length === 0);
    const linesError = computed(
        () => attempted.value && (lines()?.length ?? 1) === 0 && kpiCodes.value.length > 0,
    );

    async function submit(): Promise<void> {
        attempted.value = true;
        submitFailed.value = false;
        submitReason.value = null;
        const written = lines();
        if (!period.value || !modelId.value || kpiCodes.value.length === 0) return;
        if (written === null || written.length === 0) return;
        submitting.value = true;
        try {
            const plan = await createCompanyPlan(
                period.value,
                'sales',
                kpiCodes.value,
                modelId.value,
                written,
            );
            await router.push(`/sales-plans/${plan.id}`);
        } catch (e) {
            console.warn('[sales-plans] could not create the company plan:', e);
            submitFailed.value = true;
            submitReason.value = planErrorReason(e);
        } finally {
            submitting.value = false;
        }
    }

    return {
        year,
        index,
        kpis,
        kpiCodes,
        byCompany,
        allAmounts,
        companies,
        term,
        matches,
        searching,
        addCompany,
        removeCompany,
        amounts,
        period,
        loadFailed,
        noModel,
        badAmount,
        kpiError,
        linesError,
        submitting,
        submitFailed,
        submitReason,
        submit,
    };
}
