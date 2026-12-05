<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { CoverageType } from '../../api/planCoverage';
import { usePlanCoverage } from '../../composables/usePlanCoverage';
import { useAuthStore } from '../../stores/auth';
import OutsidePlanTable from './OutsidePlanTable.vue';
import PlanCoverageCards from './PlanCoverageCards.vue';
import PlanStatesTable from './PlanStatesTable.vue';

const props = defineProps<{ type: CoverageType }>();
const { t } = useI18n();
const authStore = useAuthStore();
const state = usePlanCoverage(props.type);
const administratorId = authStore.administrator?.id ?? 'anonymous';
</script>

<template>
    <section class="plan-coverage">
        <h2 class="plan-coverage__title">{{ t('planCoverage.title') }}</h2>
        <p class="plan-coverage__hint">{{ t(`planCoverage.hint.${type}`) }}</p>
        <PlanCoverageCards
            :type="type"
            :summary="state.summary.value"
            :failed="state.summaryFailed.value"
            @retry="state.reloadSummary"
        />
        <h3 class="plan-coverage__subtitle">{{ t('planCoverage.outsideTitle') }}</h3>
        <OutsidePlanTable :type="type" :state="state" :administrator-id="administratorId" />
        <h3 class="plan-coverage__subtitle">{{ t('planCoverage.territoriesTitle') }}</h3>
        <PlanStatesTable :type="type" :state="state" :administrator-id="administratorId" />
    </section>
</template>

<style scoped>
.plan-coverage {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.plan-coverage__title {
    margin: 8px 0 0;
    font-size: 18px;
}

.plan-coverage__subtitle {
    margin: 8px 0 0;
    font-size: 16px;
}

.plan-coverage__hint {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
