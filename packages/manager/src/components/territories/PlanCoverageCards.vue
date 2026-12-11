<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvKpiCard, MvKpiCarousel, MvSkeleton } from '@mivend/ui-kit';
import type { CoverageType, PlanCoverageSummary } from '../../api/planCoverage';

defineProps<{ type: CoverageType; summary: PlanCoverageSummary | null; failed: boolean }>();
defineEmits<{ retry: [] }>();
const { t, n } = useI18n();
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('planCoverage.failedTitle')"
        :message="t('planCoverage.failedMessage')"
        @retry="$emit('retry')"
    />
    <MvSkeleton v-else-if="!summary" />
    <MvKpiCarousel v-else>
        <MvKpiCard
            :label="t(`planCoverage.cards.outside.${type}`)"
            :value="n(type === 'product' ? summary.outsidePairs : summary.outsideCustomers)"
            :caption="
                type === 'product'
                    ? t('planCoverage.cards.customersCaption', { n: n(summary.outsideCustomers) })
                    : t('planCoverage.cards.plannedCaption', {
                          planned: n(summary.planned),
                          total: n(summary.territories),
                      })
            "
            :accent="summary.outsideCustomers > 0"
        />
        <MvKpiCard
            :label="t('planCoverage.cards.noPlan')"
            :value="n(summary.noPlan)"
            :accent="summary.noPlan > 0"
        />
        <MvKpiCard
            :label="t('planCoverage.cards.cancelled')"
            :value="n(summary.cancelled)"
            :accent="summary.cancelled > 0"
        />
        <MvKpiCard
            :label="t('planCoverage.cards.withoutAssignee')"
            :value="n(summary.withoutAssignee)"
            :accent="summary.withoutAssignee > 0"
        />
    </MvKpiCarousel>
</template>
