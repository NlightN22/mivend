import { computed, nextTick, onMounted, reactive, ref, type ComputedRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    fetchFacets,
    fetchPriceTypeCodes,
    searchDiscountCounterparties,
    type CounterpartyOption,
    type FacetOption,
} from '../api/discounts';
import { createMarketingActivity } from '../api/marketing';
import { parseBudgetMinor } from '../utils/marketingBudget';
import {
    MARKETING_FORM_FIELDS,
    validateMarketingForm,
    type MarketingFormErrors,
    type MarketingFormField,
    type MarketingFormValues,
} from '../utils/marketingFormValidation';
import { useDebouncedSearch } from './useDebouncedSearch';

export interface MarketingFormState {
    form: MarketingFormValues & {
        counterpartyIds: string[];
        contractCommitmentId: string;
        commitmentExceptionReason: string;
    };
    priceTypes: Ref<string[]>;
    facets: Ref<FacetOption[]>;
    facetValueOptions: ComputedRef<{ value: string; label: string }[]>;
    customerSearch: Ref<string>;
    customerOptions: ComputedRef<CounterpartyOption[]>;
    errors: Ref<MarketingFormErrors>;
    summary: ComputedRef<{ field: MarketingFormField; message: string }[]>;
    serverError: Ref<string>;
    submitting: Ref<boolean>;
    updateCustomers: (ids: string[]) => void;
    pickFacet: (code: string) => void;
    clearError: (field: MarketingFormField) => void;
    submit: () => Promise<string | null>;
}

// Returns the new activity id, or null when a check failed (the errors are then set and the caller focuses the first).
export function useMarketingForm(
    focusField: (field: MarketingFormField) => void,
): MarketingFormState {
    const { t } = useI18n();
    const priceTypes = ref<string[]>([]);
    const facets = ref<FacetOption[]>([]);
    const { term: customerSearch, results: customerMatches } = useDebouncedSearch(
        searchDiscountCounterparties,
        [],
    );
    const pickedCustomers = ref(new Map<string, CounterpartyOption>());
    const submitting = ref(false);
    const serverError = ref('');
    const errors = ref<MarketingFormErrors>({});
    const form = reactive({
        title: '',
        goal: '',
        budget: '',
        priceTypeCode: '',
        facetCode: '',
        facetValueCode: '',
        percent: '',
        periodFrom: '',
        periodTo: '',
        justification: '',
        counterpartyIds: [] as string[],
        contractCommitmentId: '',
        commitmentExceptionReason: '',
    });

    const facetValueOptions = computed(() => {
        const facet = facets.value.find(f => f.code === form.facetCode);
        return facet ? facet.values.map(v => ({ value: v.code, label: v.name })) : [];
    });
    const customerOptions = computed(() => {
        const picked = form.counterpartyIds.flatMap(id => pickedCustomers.value.get(id) ?? []);
        const pickedIds = new Set(picked.map(o => o.value));
        return [...picked, ...customerMatches.value.filter(o => !pickedIds.has(o.value))];
    });
    const summary = computed(() =>
        MARKETING_FORM_FIELDS.flatMap(field =>
            errors.value[field]
                ? [{ field, message: t(`marketing.form.errors.${errors.value[field]}`) }]
                : [],
        ),
    );

    function updateCustomers(ids: string[]): void {
        for (const option of customerOptions.value) pickedCustomers.value.set(option.value, option);
        form.counterpartyIds = ids;
    }
    function pickFacet(code: string): void {
        form.facetCode = code;
        form.facetValueCode = '';
        clearError('facetCode');
    }
    function clearError(field: MarketingFormField): void {
        if (!errors.value[field]) return;
        errors.value = { ...errors.value, [field]: undefined };
    }

    onMounted(async () => {
        try {
            [priceTypes.value, facets.value] = await Promise.all([
                fetchPriceTypeCodes(),
                fetchFacets(),
            ]);
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('marketing.form.submitFailed');
        }
    });

    async function submit(): Promise<string | null> {
        serverError.value = '';
        errors.value = validateMarketingForm(form);
        const first = MARKETING_FORM_FIELDS.find(f => errors.value[f]);
        if (first) {
            await nextTick();
            focusField(first);
            return null;
        }
        submitting.value = true;
        try {
            const named = form.counterpartyIds.length > 0;
            const { id } = await createMarketingActivity({
                title: form.title.trim(),
                goal: form.goal.trim() || null,
                budget: parseBudgetMinor(form.budget) as number | null,
                priceTypeCode: form.priceTypeCode,
                facetCode: form.facetCode,
                facetValueCode: form.facetValueCode,
                percent: Number(form.percent),
                periodFrom: new Date(form.periodFrom).toISOString(),
                periodTo: new Date(form.periodTo).toISOString(),
                justification: form.justification.trim(),
                counterpartyIds: named ? form.counterpartyIds : null,
                contractCommitmentId: named ? form.contractCommitmentId || null : null,
                commitmentExceptionReason: named
                    ? form.commitmentExceptionReason.trim() || null
                    : null,
            });
            return id;
        } catch (e) {
            serverError.value = e instanceof Error ? e.message : t('marketing.form.submitFailed');
            return null;
        } finally {
            submitting.value = false;
        }
    }

    return {
        form,
        priceTypes,
        facets,
        facetValueOptions,
        customerSearch,
        customerOptions,
        errors,
        summary,
        serverError,
        submitting,
        updateCustomers,
        pickFacet,
        clearError,
        submit,
    };
}
