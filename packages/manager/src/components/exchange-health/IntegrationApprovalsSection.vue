<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvStatusBadge, type AdvancedDataTableColumn } from '@mivend/ui-kit';
import {
    fetchExternalApprovalHealth,
    type ExternalApprovalHealth,
    type ExternalApprovalProblem,
} from '../../api/externalApprovals';
import {
    approvalProblemDetailView,
    approvalProblemLabelKey,
    approvalProblemVariant,
} from '../../api/externalApprovalView';
import { formatDateTime } from '../../i18n/format';
import { formatAgeSeconds } from '../../api/exchangeHealthView';
import { ageUnits } from '../../api/exchangeHealthLabels';
import ExchangeStaticTable from './ExchangeStaticTable.vue';

const { t } = useI18n();
const health = ref<ExternalApprovalHealth | null>(null);
const failed = ref(false);

onMounted(async () => {
    try {
        health.value = await fetchExternalApprovalHealth();
    } catch (e) {
        console.warn('[exchange health] could not load the approvals health:', e);
        failed.value = true;
    }
});

const col = (
    field: string,
    width: number,
    extra: Partial<AdvancedDataTableColumn> = {},
): AdvancedDataTableColumn => ({
    field,
    header: t(`externalApprovals.columns.${field}`),
    width,
    minWidth: Math.min(width, 90),
    filterConfig: { type: 'none' },
    ...extra,
});
const problemColumns = [
    col('order', 120, { required: true, priority: 10, mobile: { primary: true } }),
    col('kind', 190, { priority: 9, mobile: { badge: true } }),
    col('detail', 280, { priority: 7 }),
    col('since', 130, { priority: 6 }),
];
const counts = computed(() => {
    const r = health.value?.requests;
    if (!r) return [];
    return (
        [
            'queued',
            'sent',
            'waiting',
            'notRequired',
            'approved',
            'rejected',
            'returned',
            'cancelled',
            'failed',
        ] as const
    ).map(key => ({ key, value: r[key] }));
});
function problemDetail(p: ExternalApprovalProblem): string {
    const v = approvalProblemDetailView(p);
    const reason = v.reasonKey ? t(v.reasonKey) : v.reasonText;
    return [reason, v.rest].filter(Boolean).join(' · ');
}
const problemRows = computed(() =>
    (health.value?.problems ?? []).map(p => ({
        id: `${p.kind}-${p.orderId}-${p.requestNumber ?? ''}`,
        order: p.orderCode,
        kind: p.kind,
        detail: problemDetail(p),
        since: formatDateTime(p.since),
    })),
);
type Row = { [key: string]: unknown; kind: string };
</script>

<template>
    <MvNotice v-if="failed" variant="error">{{
        t('exchangeHealth.common.loadFailedMessage')
    }}</MvNotice>
    <template v-else-if="health">
        <p class="approvals__line">
            <span class="approvals__muted">{{ t('externalApprovals.intro') }}</span>
        </p>
        <p class="approvals__line">
            <span v-for="c in counts" :key="c.key">
                <span class="approvals__muted"
                    >{{ t(`externalApprovals.requests.${c.key}`) }}:</span
                >
                {{ c.value }}
            </span>
        </p>
        <p class="approvals__line">
            <span class="approvals__muted">{{ t('externalApprovals.resultsTitle') }}</span>
            {{
                t('externalApprovals.resultsLine', {
                    applied: health.results.applied,
                    stale: health.results.stale,
                    rejected: health.results.rejected,
                    foreign: health.results.foreign,
                })
            }}
        </p>
        <p class="approvals__line" data-test="rejected-results">
            <span class="approvals__muted">{{ t('externalApprovals.resultErrors') }}</span>
            <MvStatusBadge v-if="health.results.errors > 0" variant="danger">{{
                health.results.errors
            }}</MvStatusBadge>
            <template v-else>0</template>
        </p>
        <p class="approvals__line">
            <span class="approvals__muted">{{ t('externalApprovals.oldestWaiting') }}</span>
            {{ formatAgeSeconds(health.oldestWaitingSeconds, ageUnits()) }}
        </p>
        <MvNotice v-if="health.problemsTruncated" variant="warning">{{
            t('externalApprovals.truncated')
        }}</MvNotice>
        <ExchangeStaticTable
            :columns="problemColumns"
            :rows="problemRows"
            data-key="id"
            storage-key="exchange-approval-problems"
            :empty-message="t('externalApprovals.noProblems')"
        >
            <template #cell-kind="{ data }">
                <MvStatusBadge :variant="approvalProblemVariant((data as Row).kind)">{{
                    t(approvalProblemLabelKey((data as Row).kind))
                }}</MvStatusBadge>
            </template>
        </ExchangeStaticTable>
    </template>
</template>

<style scoped>
.approvals__line {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    font-size: 14px;
}

.approvals__muted {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
