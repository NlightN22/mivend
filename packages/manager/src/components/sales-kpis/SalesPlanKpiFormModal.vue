<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
    MvMonthField,
} from '@mivend/ui-kit';
import { useSalesPlanKpiForm } from '../../composables/useSalesPlanKpiForm';
import {
    COUNTING_UNITS,
    FACT_SOURCES,
    KPI_UNITS,
    type SalesPlanKpi,
} from '../../api/salesPlanKpis';
import { SLICE_DIMENSIONS } from '../../api/salesSlices';

const props = defineProps<{ kpi: SalesPlanKpi | null }>();
const emit = defineEmits<{ close: []; saved: [kpi: SalesPlanKpi] }>();

const { t, te } = useI18n();
const form = useSalesPlanKpiForm(props.kpi);

const unitOptions = computed(() =>
    KPI_UNITS.map(value => ({ value, label: t(`salesPlanCount.unit.${value}`) })),
);
const countingOptions = computed(() =>
    COUNTING_UNITS.map(value => ({ value, label: t(`salesPlanCount.params.${value}`) })),
);
const factOptions = computed(() => [
    { value: '', label: t('salesKpis.kpis.form.noFactSource') },
    ...FACT_SOURCES.map(value => ({ value, label: t(`salesKpis.kpis.factSource.${value}`) })),
]);
const setOptions = (
    dimension: (typeof SLICE_DIMENSIONS)[number],
): { value: string; label: string }[] => [
    { value: '', label: t('salesKpis.kpis.form.noSet') },
    ...form.setsByDimension.value[dimension].map(s => ({ value: s.code, label: s.name })),
];
const message = (key: string | null): string | undefined =>
    key ? t(`salesKpis.kpis.form.errors.${key}`) : undefined;

const failureMessage = computed(() => {
    const code = form.failureCode.value;
    return code && te(`salesKpis.kpis.form.serverErrors.${code}`)
        ? t(`salesKpis.kpis.form.serverErrors.${code}`)
        : t('salesKpis.kpis.form.failed');
});

async function submit(): Promise<void> {
    const saved = await form.submit();
    if (saved) emit('saved', saved);
}
</script>

<template>
    <MvModal
        :title="
            t(form.editing ? 'salesKpis.kpis.form.editTitle' : 'salesKpis.kpis.form.createTitle')
        "
        @close="emit('close')"
    >
        <form class="kpi-form" novalidate @submit.prevent="submit">
            <MvNotice v-if="form.editing" variant="info">{{
                t('salesKpis.kpis.form.editHint')
            }}</MvNotice>
            <MvFormField
                :label="t('salesKpis.kpis.form.name')"
                required
                :error="message(form.errors.value.name)"
            >
                <MvInput v-model="form.draft.value.name" :error="!!form.errors.value.name" />
            </MvFormField>
            <MvFormField :label="t('salesPlanCount.unit.label')">
                <MvSelect
                    v-model="form.draft.value.unit"
                    :options="unitOptions"
                    :disabled="form.editing"
                />
            </MvFormField>
            <template v-if="form.draft.value.unit === 'count'">
                <MvNotice variant="info">{{ t('salesPlanCount.definition') }}</MvNotice>
                <MvFormField :label="t('salesPlanCount.params.countingUnit')">
                    <MvSelect v-model="form.draft.value.countingUnit" :options="countingOptions" />
                    <p
                        v-if="form.draft.value.countingUnit === 'delivery-point'"
                        class="kpi-form__hint"
                    >
                        {{ t('salesPlanCount.points.note') }}
                    </p>
                </MvFormField>
                <MvFormField
                    :label="t('salesPlanCount.threshold.label')"
                    :error="message(form.errors.value.threshold)"
                >
                    <MvInput
                        v-model="form.draft.value.threshold"
                        inputmode="numeric"
                        :error="!!form.errors.value.threshold"
                    />
                    <p class="kpi-form__hint">{{ t('salesPlanCount.threshold.hint') }}</p>
                </MvFormField>
            </template>
            <MvNotice v-else-if="form.draft.value.unit === 'weight_kg'" variant="info">{{
                t('salesPlanCount.weightDefinition')
            }}</MvNotice>
            <template v-else>
                <MvCheckbox
                    v-model="form.draft.value.additive"
                    :label="t('salesKpis.kpis.form.additive')"
                />
                <MvFormField
                    :label="t('salesKpis.kpis.form.factSource')"
                    :error="message(form.errors.value.factSource)"
                >
                    <MvSelect v-model="form.draft.value.factSource" :options="factOptions" />
                    <p class="kpi-form__hint">{{ t('salesKpis.kpis.form.factSourceHint') }}</p>
                </MvFormField>
            </template>
            <fieldset class="kpi-form__sets">
                <legend>{{ t('salesKpis.kpis.form.filters') }}</legend>
                <MvNotice v-if="form.setsFailed.value" class="kpi-form__wide" variant="warning">{{
                    t('salesKpis.kpis.form.setsFailed')
                }}</MvNotice>
                <MvFormField
                    v-for="dimension in SLICE_DIMENSIONS"
                    :key="dimension"
                    :label="t(`salesKpis.dimension.${dimension}`)"
                >
                    <MvSelect
                        :model-value="form.chosen(dimension)"
                        :options="setOptions(dimension)"
                        @update:model-value="form.choose(dimension, $event)"
                    />
                </MvFormField>
                <MvNotice v-if="form.chosen('product')" class="kpi-form__wide" variant="info">{{
                    t('salesKpis.rules.factScope')
                }}</MvNotice>
            </fieldset>
            <div class="kpi-form__months">
                <MvFormField
                    :label="t('salesKpis.kpis.form.validFrom')"
                    :error="
                        form.errors.value.range
                            ? t(`salesKpis.members.errors.${form.errors.value.range}`)
                            : undefined
                    "
                >
                    <MvMonthField
                        v-model="form.draft.value.validFromMonth"
                        :error="!!form.errors.value.range"
                    />
                </MvFormField>
                <MvFormField :label="t('salesKpis.kpis.form.validTo')">
                    <MvMonthField v-model="form.draft.value.validToMonth" />
                </MvFormField>
            </div>
            <MvNotice v-if="form.failed.value" variant="warning">{{ failureMessage }}</MvNotice>
            <div class="kpi-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('common.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.kpi-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: 100%;
}
.kpi-form__sets {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
    margin: 0;
    padding: 12px;
    border: 1px solid var(--app-nav-border);
    border-radius: 10px;
}
.kpi-form__hint {
    margin: 6px 0 0;
    color: var(--app-text-grey);
    font-size: 12px;
}
.kpi-form__wide {
    grid-column: 1 / -1;
}
.kpi-form__sets legend {
    padding: 0 6px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.kpi-form__months {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 12px;
}
.kpi-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
