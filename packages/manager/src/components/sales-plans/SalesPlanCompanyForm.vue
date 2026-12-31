<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvButton,
    MvFormField,
    MvInput,
    MvMultiSelect,
    MvNotice,
    MvPanel,
    MvSelect,
} from '@mivend/ui-kit';
import { amountKey, useCreateCompanyPlan } from '../../composables/useCreateCompanyPlan';
import { metricLabel } from '../../utils/salesPlanMetric';
import { formatPeriod } from './salesPlansRows';

const { t } = useI18n();
const router = useRouter();
const form = useCreateCompanyPlan();

const monthOptions = computed(() =>
    Array.from({ length: 12 }, (_, i) => ({
        value: String(i + 1),
        label: t(`salesPlans.create.month.${i + 1}`),
    })),
);
const kpiOptions = computed(() =>
    form.kpis.value.map(k => ({ value: k.code, label: metricLabel(k.code, k.name) })),
);
const chosen = computed(() => form.kpis.value.filter(k => form.kpiCodes.value.includes(k.code)));
</script>

<template>
    <MvPanel>
        <form class="company-plan" novalidate @submit.prevent="form.submit">
            <MvNotice v-if="form.loadFailed.value" variant="warning">{{
                t('salesPlans.companyCreate.loadFailed')
            }}</MvNotice>
            <MvNotice v-else-if="form.noModel.value" variant="warning">{{
                t('salesPlans.companyCreate.noModel')
            }}</MvNotice>

            <MvFormField :label="t('salesPlans.create.period')" required>
                <div class="company-plan__period">
                    <MvSelect v-model="form.index.value" :options="monthOptions" />
                    <MvInput
                        v-model="form.year.value"
                        size="sm"
                        inputmode="numeric"
                        :maxlength="4"
                        :placeholder="t('salesPlans.create.year')"
                    />
                </div>
            </MvFormField>
            <p v-if="form.period.value" class="company-plan__hint">
                {{ formatPeriod(form.period.value.start, form.period.value.end) }}
            </p>

            <MvFormField
                :label="t('salesPlans.create.kpis')"
                required
                :error="form.kpiError.value ? t('salesPlans.create.kpisRequired') : undefined"
            >
                <MvNotice v-if="!kpiOptions.length" variant="info">{{
                    t('salesPlans.companyCreate.kpisEmpty')
                }}</MvNotice>
                <MvMultiSelect v-else v-model="form.kpiCodes.value" :options="kpiOptions" />
            </MvFormField>

            <template v-if="chosen.length">
                <h2 class="company-plan__subtitle">{{ t('salesPlans.companyCreate.amounts') }}</h2>
                <p class="company-plan__hint">{{ t('salesPlans.companyCreate.amountsHint') }}</p>
                <div
                    v-for="company in form.companies.value"
                    :key="company.subjectId"
                    class="company-plan__company"
                >
                    <strong>{{ company.name }}</strong>
                    <div class="company-plan__amounts">
                        <MvFormField
                            v-for="kpi in chosen"
                            :key="kpi.code"
                            :label="metricLabel(kpi.code, kpi.name)"
                        >
                            <MvInput
                                v-model="form.amounts.value[amountKey(company.subjectId, kpi.code)]"
                                size="sm"
                                inputmode="decimal"
                                :error="form.badAmount.value"
                            />
                        </MvFormField>
                    </div>
                </div>
                <MvNotice v-if="form.badAmount.value" variant="warning">{{
                    t('salesPlans.companyCreate.badAmount')
                }}</MvNotice>
                <MvNotice v-else-if="form.linesError.value" variant="warning">{{
                    t('salesPlans.companyCreate.linesRequired')
                }}</MvNotice>
            </template>

            <MvNotice v-if="form.submitFailed.value" variant="warning">{{
                t('salesPlans.create.submitFailed')
            }}</MvNotice>
            <div class="company-plan__actions">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="router.push('/sales-plans')"
                    >{{ t('common.cancel') }}</MvButton
                >
                <MvButton
                    native-type="submit"
                    :loading="form.submitting.value"
                    :disabled="form.noModel.value || form.loadFailed.value"
                    >{{ t('salesPlans.create.submit') }}</MvButton
                >
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.company-plan {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 640px;
}
.company-plan__period {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 8px;
}
.company-plan__hint {
    margin: -8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.company-plan__subtitle {
    margin: 4px 0 0;
    font-size: 16px;
}
.company-plan__company {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.company-plan__amounts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 8px;
}
.company-plan__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
