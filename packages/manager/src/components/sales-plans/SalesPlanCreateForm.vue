<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvButton,
    MvDateRangeField,
    MvFormField,
    MvInput,
    MvMultiSelect,
    MvNotice,
    MvPanel,
    MvSelect,
} from '@mivend/ui-kit';
import { useTerritoryCard } from '../../composables/useTerritoryCard';
import { useCreateSalesPlan } from '../../composables/useCreateSalesPlan';
import { PERIOD_PRESETS } from '../../utils/salesPlanPeriod';
import { metricLabel } from '../../utils/salesPlanMetric';
import { formatPeriod } from './salesPlansRows';
import SalesPlanOverlapNotice from './SalesPlanOverlapNotice.vue';

const { t } = useI18n();
const router = useRouter();
const props = defineProps<{ territoryId?: string }>();
const form = useCreateSalesPlan(new Date(), props.territoryId ?? null);
const territory = useTerritoryCard(
    computed(() => props.territoryId ?? ''),
    !props.territoryId,
);

const departmentOptions = computed(() =>
    form.departments.value.map(d => ({ value: d.erpId, label: d.name })),
);
const presetOptions = computed(() =>
    PERIOD_PRESETS.map(value => ({ value, label: t(`salesPlans.create.preset.${value}`) })),
);
const indexOptions = computed(() => {
    const count = form.preset.value === 'quarter' ? 4 : 12;
    return Array.from({ length: count }, (_, i) => ({
        value: String(i + 1),
        label:
            form.preset.value === 'quarter'
                ? t('salesPlans.create.quarterN', { n: i + 1 })
                : t(`salesPlans.create.month.${i + 1}`),
    }));
});
const modelOptions = computed(() => form.models.value.map(m => ({ value: m.id, label: m.name })));
const kpiOptions = computed(() =>
    form.kpis.value.map(k => ({ value: k.code, label: metricLabel(k.code, k.name) })),
);
const basisOptions = computed(() =>
    (['orders', 'sales'] as const).map(value => ({ value, label: t(`salesPlans.basis.${value}`) })),
);
const periodMessage = computed(() =>
    form.periodProblem.value
        ? t(`salesPlans.create.periodError.${form.periodProblem.value}`)
        : undefined,
);
const showIndex = computed(() => form.preset.value === 'month' || form.preset.value === 'quarter');
const showYear = computed(() => form.preset.value !== 'custom');
</script>

<template>
    <MvPanel>
        <form class="sales-plan-create" novalidate @submit.prevent="form.submit">
            <MvNotice v-if="!territoryId && form.departmentsFailed.value" variant="warning">{{
                t('salesPlans.create.departmentsFailed')
            }}</MvNotice>
            <MvFormField v-if="territoryId" :label="t('salesPlans.create.territory')">
                <p class="sales-plan-create__hint">
                    {{ territory.territory.value?.name ?? '…' }}
                    <template v-if="territory.territory.value">
                        · {{ territory.territory.value.channelName }}
                    </template>
                </p>
            </MvFormField>
            <MvFormField
                v-else
                :label="t('salesPlans.create.department')"
                required
                :error="
                    form.departmentError.value
                        ? t('salesPlans.create.departmentRequired')
                        : undefined
                "
            >
                <MvSelect
                    v-model="form.departmentId.value"
                    :options="[
                        { value: '', label: t('salesPlans.create.departmentPlaceholder') },
                        ...departmentOptions,
                    ]"
                />
            </MvFormField>

            <MvFormField :label="t('planningModels.picker.label')">
                <MvNotice v-if="form.modelsFailed.value" variant="warning">{{
                    t('planningModels.picker.loadFailed')
                }}</MvNotice>
                <MvSelect v-else v-model="form.modelId.value" :options="modelOptions" />
                <p class="sales-plan-create__note">{{ t('planningModels.picker.hint') }}</p>
            </MvFormField>

            <MvFormField :label="t('salesPlans.create.period')" required :error="periodMessage">
                <div class="sales-plan-create__period">
                    <MvSelect v-model="form.preset.value" :options="presetOptions" />
                    <MvSelect v-if="showIndex" v-model="form.index.value" :options="indexOptions" />
                    <MvInput
                        v-if="showYear"
                        v-model="form.year.value"
                        size="sm"
                        inputmode="numeric"
                        :maxlength="4"
                        :error="form.periodProblem.value === 'badYear'"
                        :placeholder="t('salesPlans.create.year')"
                    />
                    <MvDateRangeField
                        v-else
                        v-model:from="form.from.value"
                        v-model:to="form.to.value"
                    />
                </div>
            </MvFormField>
            <p
                v-if="form.period.value && !form.periodProblem.value"
                class="sales-plan-create__hint"
            >
                {{ formatPeriod(form.period.value.start, form.period.value.end) }}
            </p>

            <MvFormField
                :label="t('salesPlans.create.kpis')"
                required
                :error="form.kpiError.value ? t('salesPlans.create.kpisRequired') : undefined"
            >
                <MvNotice v-if="form.kpisFailed.value" variant="warning">{{
                    t('salesPlans.create.kpisFailed')
                }}</MvNotice>
                <MvNotice v-else-if="!kpiOptions.length" variant="info">{{
                    t('salesPlans.create.kpisEmpty')
                }}</MvNotice>
                <MvMultiSelect v-else v-model="form.kpiCodes.value" :options="kpiOptions" />
                <p v-if="form.countHidden.value" class="sales-plan-create__note">
                    {{ t('salesPlanCount.territoryOnly') }}
                </p>
            </MvFormField>

            <MvFormField :label="t('salesPlans.create.basis')">
                <MvSelect v-model="form.basis.value" :options="basisOptions" />
            </MvFormField>

            <MvNotice v-if="form.existing.value" variant="warning">
                {{ t('salesPlans.create.exists') }}
                <RouterLink
                    v-if="form.existing.value.id"
                    class="sales-plan-create__link"
                    :to="`/sales-plans/${form.existing.value.id}`"
                    >{{ t('salesPlans.create.openExisting') }}</RouterLink
                >
            </MvNotice>
            <MvNotice
                v-else-if="
                    !territoryId && !form.departments.value.length && !form.departmentsFailed.value
                "
                variant="info"
                >{{ t('salesPlans.create.noDepartments') }}</MvNotice
            >
            <SalesPlanOverlapNotice v-if="form.overlap.value" :overlap="form.overlap.value" />
            <MvNotice v-if="form.submitFailed.value" variant="warning">{{
                t('salesPlans.create.submitFailed')
            }}</MvNotice>

            <div class="sales-plan-create__actions">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="router.push('/sales-plans')"
                    >{{ t('common.cancel') }}</MvButton
                >
                <MvButton
                    native-type="submit"
                    :loading="form.submitting.value"
                    :disabled="!!form.existing.value"
                    >{{ t('salesPlans.create.submit') }}</MvButton
                >
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.sales-plan-create {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 640px;
}
.sales-plan-create__period {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 8px;
}
.sales-plan-create__link {
    color: inherit;
    text-decoration: underline;
}
.sales-plan-create__hint {
    margin: -8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.sales-plan-create__note {
    margin: 6px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.sales-plan-create__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
