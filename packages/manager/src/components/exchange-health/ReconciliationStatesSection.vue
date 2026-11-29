<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvStatusBadge, type AdvancedDataTableColumn } from '@mivend/ui-kit';
import { fetchReconciliationStates, type ReconciliationStateRow } from '../../api/exchangeHealth';
import ExchangeStaticTable from './ExchangeStaticTable.vue';

type Variant = 'success' | 'warning' | 'danger' | 'neutral';

const { t, te } = useI18n();
const rows = ref<ReconciliationStateRow[]>([]);
const failed = ref(false);

onMounted(async () => {
    try {
        rows.value = await fetchReconciliationStates();
    } catch (e) {
        console.warn('[exchange health] could not load the reconciliation states:', e);
        failed.value = true;
    }
});

const col = (
    field: string,
    width: number,
    extra: Partial<AdvancedDataTableColumn> = {},
): AdvancedDataTableColumn => ({
    field,
    header: t(`exchangeHealth.reconciliationStates.columns.${field}`),
    width,
    minWidth: width,
    filterConfig: { type: 'none' },
    ...extra,
});
const columns = [
    col('aggregateType', 280, { required: true, priority: 10, mobile: { primary: true } }),
    col('state', 160, { priority: 9, mobile: { badge: true } }),
    col('ourCount', 100, { align: 'end', priority: 8 }),
    col('theirCount', 130, { align: 'end', priority: 8 }),
    col('gap', 90, { align: 'end', priority: 9 }),
    col('explainedGap', 110, { align: 'end', priority: 6 }),
    col('heal', 300, { priority: 9 }),
];

const variantOf: Record<string, Variant> = {
    'in-sync': 'success',
    seeding: 'neutral',
    converging: 'warning',
    stalled: 'danger',
};
const tableRows = computed(() =>
    rows.value.map(r => ({
        ...r,
        id: r.aggregateType,
        filter: te(`exchangeHealth.reconciliationStates.filters.${r.aggregateType}`)
            ? t(`exchangeHealth.reconciliationStates.filters.${r.aggregateType}`)
            : t('exchangeHealth.reconciliationStates.filters.default'),
        heal: r.healOutcome
            ? `${t(`exchangeHealth.reconciliationStates.outcomes.${r.healOutcome}`)}${
                  r.healRealRun === false && r.healOutcome !== 'dry-run-only'
                      ? ` (${t('exchangeHealth.reconciliationStates.dryRun')})`
                      : ''
              }`
            : '—',
    })),
);
type Row = (typeof tableRows.value)[number];
</script>

<template>
    <section class="exchange-states">
        <h2>{{ t('exchangeHealth.reconciliationStates.title') }}</h2>
        <MvNotice v-if="failed" variant="error">{{
            t('exchangeHealth.reconciliationStates.loadFailed')
        }}</MvNotice>
        <ExchangeStaticTable
            v-else
            :columns="columns"
            :rows="tableRows"
            data-key="id"
            storage-key="exchange-reconciliation-states"
            :row-height-px="64"
            :empty-message="t('exchangeHealth.reconciliationStates.empty')"
        >
            <template #cell-aggregateType="{ data }">
                <div class="exchange-states__kind">
                    <span>{{ (data as Row).aggregateType }}</span>
                    <span class="exchange-states__filter">{{ (data as Row).filter }}</span>
                </div>
            </template>
            <template #cell-heal="{ data }">
                <span class="exchange-states__heal">{{ (data as Row).heal }}</span>
            </template>
            <template #cell-state="{ data }">
                <MvStatusBadge :variant="variantOf[(data as Row).state] ?? 'neutral'">{{
                    t(`exchangeHealth.reconciliationStates.states.${(data as Row).state}`)
                }}</MvStatusBadge>
                <MvStatusBadge v-if="(data as Row).seedingAlarm" variant="danger">{{
                    t('exchangeHealth.reconciliationStates.seedingAlarm')
                }}</MvStatusBadge>
            </template>
        </ExchangeStaticTable>
    </section>
</template>

<style scoped>
.exchange-states__kind,
.exchange-states__heal {
    display: flex;
    flex-direction: column;
    min-width: 0;
    white-space: normal;
    line-height: 1.25;
}

.exchange-states__filter {
    font-size: 0.8em;
    color: var(--el-text-color-secondary);
}
</style>
