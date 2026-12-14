<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateRangeField,
    MvInput,
    MvMultiSelect,
    MvNotice,
    MvSelect,
    datePeriodError,
} from '@mivend/ui-kit';
import {
    fetchFacets,
    fetchPriceTypeCodes,
    searchDiscountCounterparties,
    type CounterpartyOption,
    type FacetOption,
} from '../../api/discounts';
import { createMarketingActivity } from '../../api/marketing';
import DiscountGrantCommitmentFields from '../discounts/DiscountGrantCommitmentFields.vue';
import { MAX_GOAL_LENGTH, parseBudgetMinor } from '../../utils/marketingBudget';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';

const emit = defineEmits<{ created: [id: string]; cancel: [] }>();
const { t } = useI18n();

const priceTypes = ref<string[]>([]);
const facets = ref<FacetOption[]>([]);
const { term: customerSearch, results: customerMatches } = useDebouncedSearch(
    searchDiscountCounterparties,
    [],
);
const pickedCustomers = ref(new Map<string, CounterpartyOption>());
const submitting = ref(false);
const error = ref('');
const form = reactive({
    title: '',
    priceTypeCode: '',
    facetCode: '',
    facetValueCode: '',
    percent: '',
    periodFrom: '',
    periodTo: '',
    justification: '',
    goal: '',
    budget: '',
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

function updateCustomers(ids: string[]): void {
    for (const option of customerOptions.value) pickedCustomers.value.set(option.value, option);
    form.counterpartyIds = ids;
}
function pickFacet(code: string): void {
    form.facetCode = code;
    form.facetValueCode = '';
}

onMounted(async () => {
    try {
        [priceTypes.value, facets.value] = await Promise.all([
            fetchPriceTypeCodes(),
            fetchFacets(),
        ]);
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('marketing.form.submitFailed');
    }
});

async function submit(): Promise<void> {
    error.value = '';
    const percent = Number(form.percent);
    if (
        !form.title.trim() ||
        !form.priceTypeCode ||
        !form.facetCode ||
        !form.facetValueCode ||
        !form.percent ||
        !form.periodFrom ||
        !form.periodTo ||
        !form.justification.trim()
    ) {
        error.value = t('marketing.form.fillRequired');
        return;
    }
    if (!(percent > 0 && percent <= 100)) {
        error.value = t('marketing.form.percentInvalid');
        return;
    }
    if (datePeriodError(form.periodFrom, form.periodTo)) {
        error.value = t('marketing.form.periodInvalid');
        return;
    }
    if (form.goal.trim().length > MAX_GOAL_LENGTH) {
        error.value = t('marketing.form.goalTooLong');
        return;
    }
    const budget = parseBudgetMinor(form.budget);
    if (budget === 'invalid') {
        error.value = t('marketing.form.budgetInvalid');
        return;
    }
    submitting.value = true;
    try {
        const { id } = await createMarketingActivity({
            title: form.title.trim(),
            goal: form.goal.trim() || null,
            budget,
            priceTypeCode: form.priceTypeCode,
            facetCode: form.facetCode,
            facetValueCode: form.facetValueCode,
            percent,
            periodFrom: new Date(form.periodFrom).toISOString(),
            periodTo: new Date(form.periodTo).toISOString(),
            justification: form.justification.trim(),
            counterpartyIds: form.counterpartyIds.length ? form.counterpartyIds : null,
            contractCommitmentId: form.counterpartyIds.length
                ? form.contractCommitmentId || null
                : null,
            commitmentExceptionReason: form.counterpartyIds.length
                ? form.commitmentExceptionReason.trim() || null
                : null,
        });
        emit('created', id);
    } catch (e) {
        error.value = e instanceof Error ? e.message : t('marketing.form.submitFailed');
    } finally {
        submitting.value = false;
    }
}
</script>

<template>
    <div class="marketing-form">
        <label class="marketing-form__field">
            {{ t('marketing.form.name') }}
            <MvInput
                size="sm"
                :model-value="form.title"
                :maxlength="200"
                :placeholder="t('marketing.form.nameHint')"
                @update:model-value="form.title = $event"
            />
        </label>

        <div class="marketing-form__pair">
            <label class="marketing-form__field">
                {{ t('marketing.form.goal') }}
                <MvInput
                    size="sm"
                    :model-value="form.goal"
                    :maxlength="MAX_GOAL_LENGTH"
                    :placeholder="t('marketing.form.goalHint')"
                    @update:model-value="form.goal = $event"
                />
            </label>
            <label class="marketing-form__field">
                {{ t('marketing.form.budget') }}
                <MvInput
                    size="sm"
                    inputmode="decimal"
                    :model-value="form.budget"
                    :placeholder="t('marketing.form.budgetHint')"
                    @update:model-value="form.budget = $event"
                />
            </label>
        </div>

        <div class="marketing-form__grid">
            <label class="marketing-form__field">
                {{ t('marketing.form.priceType') }}
                <MvSelect
                    :model-value="form.priceTypeCode"
                    :options="[
                        { value: '', label: t('marketing.form.selectPriceType') },
                        ...priceTypes.map(p => ({ value: p, label: p })),
                    ]"
                    @update:model-value="form.priceTypeCode = $event"
                />
            </label>
            <label class="marketing-form__field">
                {{ t('marketing.form.productGroup') }}
                <MvSelect
                    :model-value="form.facetCode"
                    :options="[
                        { value: '', label: t('marketing.form.selectProperty') },
                        ...facets.map(f => ({ value: f.code, label: f.name })),
                    ]"
                    @update:model-value="pickFacet"
                />
            </label>
            <label class="marketing-form__field">
                {{ t('marketing.form.value') }}
                <MvSelect
                    :model-value="form.facetValueCode"
                    :options="[
                        { value: '', label: t('marketing.form.selectValue') },
                        ...facetValueOptions,
                    ]"
                    @update:model-value="form.facetValueCode = $event"
                />
            </label>
            <label class="marketing-form__field">
                {{ t('marketing.form.percent') }}
                <MvInput
                    size="sm"
                    type="number"
                    :model-value="form.percent"
                    @update:model-value="form.percent = $event"
                />
            </label>
            <MvDateRangeField
                v-model:from="form.periodFrom"
                v-model:to="form.periodTo"
                class="marketing-form__period"
                :from-label="t('marketing.form.periodFrom')"
                :to-label="t('marketing.form.periodTo')"
            />
        </div>

        <label class="marketing-form__field">
            {{ t('marketing.form.customers') }}
            <span class="marketing-form__hint">{{ t('marketing.form.customersHint') }}</span>
            <MvInput
                size="sm"
                :model-value="customerSearch"
                :placeholder="t('marketing.form.customerSearch')"
                @update:model-value="customerSearch = $event"
            />
            <MvMultiSelect
                :model-value="form.counterpartyIds"
                :options="customerOptions"
                @update:model-value="updateCustomers"
            />
        </label>

        <DiscountGrantCommitmentFields
            v-if="form.counterpartyIds.length"
            v-model:commitment-id="form.contractCommitmentId"
            v-model:reason="form.commitmentExceptionReason"
            :counterparty-ids="form.counterpartyIds"
        />

        <label class="marketing-form__field">
            {{ t('marketing.form.justification') }}
            <textarea
                v-model="form.justification"
                rows="3"
                :placeholder="t('marketing.form.justificationHint')"
            />
        </label>

        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>

        <div class="marketing-form__actions">
            <MvButton :loading="submitting" @click="submit">{{
                t('marketing.form.submit')
            }}</MvButton>
            <button type="button" class="marketing-form__cancel" @click="emit('cancel')">
                {{ t('marketing.form.cancel') }}
            </button>
        </div>
    </div>
</template>

<style scoped>
.marketing-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.marketing-form__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
}

.marketing-form__pair {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: 14px;
}

.marketing-form__period {
    grid-column: span 2;
}

.marketing-form__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-weight: 800;
    color: var(--el-text-color-secondary);
}

.marketing-form__hint {
    font-size: 11px;
    text-transform: none;
    font-weight: 400;
}

.marketing-form__field textarea {
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    font-family: inherit;
    font-size: 14px;
    font-weight: 400;
    text-transform: none;
    letter-spacing: normal;
    resize: vertical;
}

.marketing-form__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.marketing-form__cancel {
    background: none;
    border: none;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    cursor: pointer;
}

@media (max-width: 800px) {
    .marketing-form__grid,
    .marketing-form__pair {
        grid-template-columns: minmax(0, 1fr);
    }

    .marketing-form__period {
        grid-column: auto;
    }
}
</style>
