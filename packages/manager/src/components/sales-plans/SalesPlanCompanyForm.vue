<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvButton,
    MvCheckbox,
    MvEntityActionButton,
    MvFormField,
    MvInput,
    MvMultiSelect,
    MvNotice,
    MvPanel,
    MvSelect,
} from '@mivend/ui-kit';
import { amountKey, useCreateCompanyPlan } from '../../composables/useCreateCompanyPlan';
import UnitInput from '../UnitInput.vue';
import { useCurrency } from '../../composables/useCurrency';
import { kpiUnitSuffix } from '../../utils/salesPlanKpiAmount';
import { isCountKpi } from '../../utils/salesPlanCount';
import { metricLabel } from '../../utils/salesPlanMetric';
import { formatPeriod } from './salesPlansRows';

const { t } = useI18n();
const router = useRouter();
const form = useCreateCompanyPlan();
const { currencySymbol } = useCurrency();

const monthOptions = computed(() =>
    Array.from({ length: 12 }, (_, i) => ({
        value: String(i + 1),
        label: t(`salesPlans.create.month.${i + 1}`),
    })),
);
const kpiOptions = computed(() =>
    form.kpis.value.map(k => ({ value: k.code, label: metricLabel(k.code, k.name) })),
);
const suffixOf = (kpi: (typeof form.kpis.value)[number]): string =>
    kpiUnitSuffix(kpi, {
        currency: currencySymbol(),
        kg: t('salesPlanCount.kg'),
        partners: t('salesPlanCount.partners'),
        points: t('salesPlanCount.pointsUnit'),
    });
const chosen = computed(() => form.kpis.value.filter(k => form.kpiCodes.value.includes(k.code)));
const amountKpis = computed(() => chosen.value.filter(k => !isCountKpi(k)));
const hasCount = computed(() => chosen.value.some(isCountKpi));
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

            <template v-if="chosen.length && !form.byCompany.value">
                <h2 class="company-plan__subtitle">{{ t('salesPlans.companyCreate.amounts') }}</h2>
                <p class="company-plan__hint">{{ t('salesPlans.companyCreate.allHint') }}</p>
                <div class="company-plan__amounts">
                    <MvFormField
                        v-for="kpi in amountKpis"
                        :key="kpi.code"
                        :label="metricLabel(kpi.code, kpi.name)"
                    >
                        <UnitInput
                            v-model="form.allAmounts.value[kpi.code]"
                            size="sm"
                            :unit="suffixOf(kpi)"
                            :aria-label="metricLabel(kpi.code, kpi.name)"
                            :error="form.badAmount.value"
                        />
                    </MvFormField>
                </div>
                <MvNotice v-if="form.badAmount.value" variant="warning">{{
                    t('salesPlans.companyCreate.badAmount')
                }}</MvNotice>
            </template>

            <MvNotice v-if="hasCount" variant="info">{{
                t('salesPlans.companyCreate.countPerChannel')
            }}</MvNotice>

            <MvCheckbox v-model="form.byCompany.value">{{
                t('salesPlans.companyCreate.byCompany')
            }}</MvCheckbox>

            <MvFormField
                v-if="form.byCompany.value"
                :label="t('salesPlans.companyCreate.companies')"
                required
            >
                <MvInput
                    v-model="form.term.value"
                    :placeholder="t('salesPlans.companyCreate.search')"
                />
                <MvNotice
                    v-if="
                        form.term.value.trim() &&
                        !form.searching.value &&
                        !form.matches.value.length
                    "
                    variant="info"
                    >{{ t('salesPlans.editor.noMatches') }}</MvNotice
                >
                <ul v-if="form.matches.value.length" class="company-plan__matches">
                    <li v-for="option in form.matches.value" :key="option.subjectId">
                        <button type="button" @click="form.addCompany(option)">
                            {{ option.name }}
                        </button>
                    </li>
                </ul>
            </MvFormField>

            <template v-if="chosen.length && form.byCompany.value && form.companies.value.length">
                <h2 class="company-plan__subtitle">{{ t('salesPlans.companyCreate.amounts') }}</h2>
                <p class="company-plan__hint">{{ t('salesPlans.companyCreate.amountsHint') }}</p>
                <div
                    v-for="company in form.companies.value"
                    :key="company.subjectId"
                    class="company-plan__company"
                >
                    <div class="company-plan__name">
                        <strong>{{ company.name }}</strong>
                        <MvEntityActionButton
                            size="sm"
                            action="remove"
                            :label="t('salesPlans.editor.remove')"
                            @click="form.removeCompany(company.subjectId)"
                        />
                    </div>
                    <div class="company-plan__amounts">
                        <MvFormField
                            v-for="kpi in amountKpis"
                            :key="kpi.code"
                            :label="metricLabel(kpi.code, kpi.name)"
                        >
                            <UnitInput
                                v-model="form.amounts.value[amountKey(company.subjectId, kpi.code)]"
                                size="sm"
                                :unit="suffixOf(kpi)"
                                :aria-label="`${company.name}, ${metricLabel(kpi.code, kpi.name)}`"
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
.company-plan__matches {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
}
.company-plan__matches button {
    width: 100%;
    padding: 8px 10px;
    border: 1px solid var(--app-nav-border);
    border-radius: 8px;
    background: var(--app-surface);
    color: var(--app-text-body2);
    text-align: left;
    cursor: pointer;
}
.company-plan__name {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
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
