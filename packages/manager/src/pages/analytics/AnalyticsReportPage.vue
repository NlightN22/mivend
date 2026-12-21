<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvInDevelopment, MvNotice, MvSkeleton, MvStatusBadge } from '@mivend/ui-kit';
import { REPORT_STATUS_VARIANT } from '../../api/analytics';
import { useAnalyticsReports } from '../../composables/useAnalyticsReports';
import OrderAnalyticsReport from '../../components/analytics/OrderAnalyticsReport.vue';
import DiscountBonusReport from '../../components/analytics/DiscountBonusReport.vue';
import SalesAnalyticsReport from '../../components/analytics/SalesAnalyticsReport.vue';

const { t } = useI18n();
const key = String(useRoute().params.report);
const { reports, loading, failed, load } = useAnalyticsReports();
const report = computed(() => reports.value.find(r => r.key === key) ?? null);
</script>

<template>
    <div class="report-page">
        <RouterLink class="report-page__back" to="/analytics">{{
            t('analytics.report.back')
        }}</RouterLink>
        <MvSkeleton v-if="loading" height="64px" />
        <MvErrorState
            :retry-label="t('common.retry')"
            v-else-if="failed"
            :title="t('analytics.catalog.loadFailedTitle')"
            :message="t('analytics.catalog.loadFailedMessage')"
            @retry="load"
        />
        <MvNotice v-else-if="!report" variant="warning">
            {{ t('analytics.report.notFound') }}
        </MvNotice>
        <template v-else>
            <h1 class="report-page__title">
                {{ report.title }}
                <GlossaryHint term="analyticsReport" />
            </h1>
            <MvInDevelopment
                v-if="report.status === 'in_development'"
                :badge="t('common.inDevelopment')"
                placeholder=""
            />
            <MvStatusBadge v-else :variant="REPORT_STATUS_VARIANT[report.status] ?? 'neutral'">
                {{ t(`analytics.status.${report.status}`) }}
            </MvStatusBadge>
            <p class="report-page__text">{{ report.description }}</p>
            <OrderAnalyticsReport
                v-if="report.key === 'orders'"
                class="report-page__report"
                storage-key="order-analytics"
            />
            <SalesAnalyticsReport
                v-else-if="report.key === 'sales'"
                class="report-page__report"
                storage-key="sales-analytics"
            />
            <DiscountBonusReport
                v-else-if="report.key === 'discounts-bonuses'"
                class="report-page__report"
                storage-key="discount-bonus-report"
            />
            <template v-else>
                <MvNotice v-if="report.status === 'planned'" variant="info">{{
                    t('analytics.report.notBuilt')
                }}</MvNotice>
                <h2 class="report-page__subtitle">{{ t('analytics.report.notes') }}</h2>
                <p class="report-page__text">{{ report.note }}</p>
            </template>
        </template>
    </div>
</template>

<style scoped>
.report-page {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
}

.report-page > * {
    max-width: 720px;
}

.report-page > .report-page__report {
    align-self: stretch;
    max-width: none;
}

.report-page__back {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    text-decoration: none;
}

.report-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.report-page__subtitle {
    margin: 8px 0 0;
    font-size: 16px;
}

.report-page__text {
    margin: 0;
    color: var(--el-text-color-secondary);
}

@media (max-width: 800px) {
    .report-page__title {
        font-size: 22px;
    }
}
</style>
