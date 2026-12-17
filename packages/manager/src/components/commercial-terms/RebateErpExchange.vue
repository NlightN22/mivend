<script setup lang="ts">
import { computed, h, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import type { Column } from 'element-plus';
import {
    MvButton,
    MvErrorState,
    MvNotice,
    MvPagination,
    MvStatusBadge,
    MvTable,
    type StatusBadgeVariant,
    type TableRow,
} from '@mivend/ui-kit';
import { ERP_ANOMALIES_PAGE } from '../../api/rebateErp';
import type { Ownership } from '../../api/ownership';
import { sendRebateReview } from '../../api/rebateReview';
import { useRebateErpExchange } from '../../composables/useRebateErpExchange';
import { formatDate, formatMoney } from '../../i18n/format';
import { rebateSettlementLink } from '../../utils/relatedDocuments';
import { ERP_ANOMALY_VARIANT, ERP_STATE_VARIANT } from '../../utils/rebateErpView';

const props = defineProps<{ ownership: Ownership; canReview: boolean }>();
const { t } = useI18n();
const router = useRouter();
const state = useRebateErpExchange(toRef(props, 'ownership'));

const badge = (variant: string, map: Record<string, StatusBadgeVariant>, label: string) =>
    h(MvStatusBadge, { variant: map[variant] ?? 'neutral' }, () => label);

const summaryColumns = computed<Column<TableRow>[]>(() => [
    { key: 'period', title: t('rebateErp.summary.period'), dataKey: 'period', width: 120 },
    { key: 'kind', title: t('rebateErp.summary.kind'), dataKey: 'kind', width: 140 },
    {
        key: 'state',
        title: t('rebateErp.summary.state'),
        dataKey: 'state',
        width: 200,
        cellRenderer: ({ rowData }) =>
            badge(
                (rowData as TableRow).stateKey as string,
                ERP_STATE_VARIANT,
                (rowData as TableRow).state as string,
            ),
    },
    {
        key: 'count',
        title: t('rebateErp.summary.count'),
        dataKey: 'count',
        width: 100,
        align: 'right',
    },
    {
        key: 'amount',
        title: t('rebateErp.summary.amount'),
        dataKey: 'amount',
        width: 180,
        align: 'right',
    },
    { key: 'oldest', title: t('rebateErp.summary.oldestSent'), dataKey: 'oldest', width: 160 },
]);

const summaryRows = computed<TableRow[]>(() =>
    (state.summary.value?.rows ?? []).map(row => ({
        period: row.period,
        kind: t(`rebateErp.kind.${row.kind}`),
        stateKey: row.state,
        state: t(`rebateErp.state.${row.state}`),
        count: row.count,
        amount: formatMoney(row.amount, row.currency),
        oldest: row.oldestSentAt ? formatDate(row.oldestSentAt) : '—',
    })),
);

const resend = async (uuid: string): Promise<void> => {
    await sendRebateReview({ action: 'resend', uuid, revision: 0, text: '', amount: 0 });
    state.reload();
};

const anomalyColumns = computed<Column<TableRow>[]>(() => [
    { key: 'number', title: t('rebateErp.anomalies.number'), dataKey: 'number', width: 110 },
    {
        key: 'anomaly',
        title: t('rebateErp.anomalies.anomaly'),
        dataKey: 'anomaly',
        width: 200,
        cellRenderer: ({ rowData }) =>
            badge(
                (rowData as TableRow).anomalyKey as string,
                ERP_ANOMALY_VARIANT,
                (rowData as TableRow).anomaly as string,
            ),
    },
    { key: 'detail', title: t('rebateErp.anomalies.detail'), dataKey: 'detail', width: 200 },
    { key: 'partner', title: t('rebateErp.anomalies.partner'), dataKey: 'partner', width: 160 },
    { key: 'periodTo', title: t('rebateErp.anomalies.periodTo'), dataKey: 'periodTo', width: 120 },
    {
        key: 'amount',
        title: t('rebateErp.anomalies.amount'),
        dataKey: 'amount',
        width: 130,
        align: 'right',
    },
    {
        key: 'actions',
        title: '',
        dataKey: 'uuid',
        width: 220,
        cellRenderer: ({ rowData }) => {
            const row = rowData as TableRow;
            if (!row.canResend || !props.canReview) return h('span');
            return h(
                MvButton,
                {
                    size: 'sm',
                    'data-testid': 'rebate-erp-resend',
                    onClick: (event: Event) => {
                        event.stopPropagation();
                        void resend(row.uuid as string);
                    },
                },
                () => t('rebatePages.review.actions.resend'),
            );
        },
    },
]);

const detailText = (anomaly: string, detail: string | null, currency: string): string => {
    if (detail === null) return '—';
    if (anomaly !== 'amountChanged') return t(`rebateErp.detail.${anomaly}`, { detail });
    const [sent, now] = detail.split('/').map(Number);
    if (!Number.isFinite(sent) || !Number.isFinite(now)) return '—';
    return t('rebateErp.detail.amountChanged', {
        sent: formatMoney(sent, currency),
        now: formatMoney(now, currency),
    });
};

const anomalyRows = computed<TableRow[]>(() =>
    state.anomalies.value.map(a => ({
        uuid: a.settlementUuid,
        number: a.number,
        anomalyKey: a.anomaly,
        anomaly: t(`rebateErp.anomaly.${a.anomaly}`),
        detail: detailText(a.anomaly, a.detail, a.currency),
        partner: a.partnerName ?? '—',
        periodTo: formatDate(a.periodTo),
        amount: formatMoney(a.amount, a.currency),
        canResend: a.canResend,
    })),
);

const open = ({ rowData }: { rowData: TableRow }): void => {
    void router.push(rebateSettlementLink(rowData.uuid as string));
};
const height = (rows: number): number => Math.max(rows, 1) * 52 + 56;
</script>

<template>
    <section class="rebate-erp" data-testid="rebate-erp-exchange">
        <h2 class="rebate-erp__title">{{ t('rebateErp.title') }}</h2>
        <p class="rebate-erp__hint">
            {{ t('rebateErp.hint', { days: state.summary.value?.unansweredDays ?? 14 }) }}
        </p>
        <MvErrorState
            v-if="state.failed.value"
            :retry-label="t('common.retry')"
            :title="t('commercialTerms.rebates.loadFailedTitle')"
            :message="t('commercialTerms.rebates.loadFailedMessage')"
            @retry="state.reload"
        />
        <template v-else>
            <MvNotice v-if="state.summary.value?.oldestUnansweredDays != null" variant="info">{{
                t('rebateErp.oldest', { days: state.summary.value.oldestUnansweredDays })
            }}</MvNotice>
            <MvTable
                :columns="summaryColumns"
                :data="summaryRows"
                :loading="state.loading.value"
                :height="height(summaryRows.length)"
                :empty-text="t('rebateErp.summary.empty')"
                data-testid="rebate-erp-summary"
            />
            <h3 class="rebate-erp__sub">{{ t('rebateErp.anomalies.title') }}</h3>
            <MvTable
                :columns="anomalyColumns"
                :data="anomalyRows"
                :loading="state.loading.value"
                :height="height(anomalyRows.length)"
                :empty-text="t('rebateErp.anomalies.empty')"
                data-testid="rebate-erp-anomalies"
                @row-click="open"
            />
            <MvPagination
                v-if="state.totalAnomalies.value > ERP_ANOMALIES_PAGE"
                v-model:page="state.page.value"
                :page-size="ERP_ANOMALIES_PAGE"
                :total="state.totalAnomalies.value"
            />
        </template>
    </section>
</template>

<style scoped>
.rebate-erp {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 28px;
}

.rebate-erp__title {
    margin: 0;
    font-size: 20px;
}

.rebate-erp__sub {
    margin: 10px 0 0;
    font-size: 16px;
}

.rebate-erp :deep(.mv-status-badge) {
    max-width: 100%;
    white-space: normal;
}

.rebate-erp__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
