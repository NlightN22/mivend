<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvSkeleton } from '@mivend/ui-kit';
import PlanTotalsCompanyGap from '../../components/plan-totals/PlanTotalsCompanyGap.vue';
import PlanTotalsCards from '../../components/plan-totals/PlanTotalsCards.vue';
import PlanTotalsPartnersTable from '../../components/plan-totals/PlanTotalsPartnersTable.vue';
import PlanTotalsTeamTable from '../../components/plan-totals/PlanTotalsTeamTable.vue';
import PlanTotalsToolbar from '../../components/plan-totals/PlanTotalsToolbar.vue';
import { useCompanyGap } from '../../composables/useCompanyGap';
import { usePartnerTotalsPage } from '../../composables/usePartnerTotalsPage';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const authStore = useAuthStore();
const state = usePartnerTotalsPage();
const companyGap = useCompanyGap(() => (state.kind.value === 'month' ? state.value.value : null));
const administratorId = authStore.administrator?.id ?? 'anonymous';
const trail = computed(() => state.level.value?.path ?? []);
</script>

<template>
    <div class="plan-totals-page">
        <div>
            <div class="plan-totals-page__breadcrumb">{{ t('planTotals.breadcrumb') }}</div>
            <h1 class="plan-totals-page__title">
                {{ t('planTotals.title') }}
                <GlossaryHint term="planTotals" />
            </h1>
            <p class="plan-totals-page__hint">{{ t('planTotals.hint') }}</p>
        </div>
        <PlanTotalsToolbar :state="state" />
        <MvErrorState
            :retry-label="t('common.retry')"
            v-if="state.failed.value"
            :title="t('planTotals.failedTitle')"
            :message="t('planTotals.failedMessage')"
            @retry="state.reload"
        />
        <template v-else>
            <nav v-if="state.person.value" class="plan-totals-page__trail">
                <button type="button" class="mv-cell-link" @click="state.person.value = ''">
                    {{ t('planTotals.top') }}
                </button>
                <template v-for="(step, index) in trail" :key="step.personErpId">
                    <span aria-hidden="true">/</span>
                    <strong v-if="index === trail.length - 1">{{
                        step.name ?? t('planTotals.unnamed', { id: step.personErpId })
                    }}</strong>
                    <button
                        v-else
                        type="button"
                        class="mv-cell-link"
                        @click="state.person.value = step.personErpId"
                    >
                        {{ step.name ?? t('planTotals.unnamed', { id: step.personErpId }) }}
                    </button>
                </template>
            </nav>
            <PlanTotalsCompanyGap v-if="companyGap.gap.value" :gap="companyGap.gap.value" />
            <MvSkeleton v-if="!state.level.value" />
            <PlanTotalsCards v-else :level="state.level.value" />
            <template v-if="state.level.value?.childCount">
                <h2 class="plan-totals-page__subtitle">{{ t('planTotals.teamTitle') }}</h2>
                <PlanTotalsTeamTable :state="state" :administrator-id="administratorId" />
            </template>
            <h2 class="plan-totals-page__subtitle">{{ t('planTotals.partnersTitle') }}</h2>
            <PlanTotalsPartnersTable :list="state.partners" :administrator-id="administratorId" />
        </template>
    </div>
</template>

<style scoped>
.plan-totals-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.plan-totals-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.plan-totals-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.plan-totals-page__hint {
    margin: 6px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}

.plan-totals-page__subtitle {
    margin: 8px 0 0;
    font-size: 18px;
}

.plan-totals-page__trail {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 14px;
}

.plan-totals-page__trail button {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
    color: var(--el-color-primary);
}

@media (max-width: 800px) {
    .plan-totals-page__breadcrumb {
        display: none;
    }

    .plan-totals-page__title {
        font-size: 22px;
    }
}
</style>
