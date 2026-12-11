<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvFilterChips,
    MvNotice,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    type FilterChip,
} from '@mivend/ui-kit';
import { useSalesPlanKpiList, type KpiView } from '../../composables/useSalesPlanKpiList';
import type { SalesPlanKpi } from '../../api/salesPlanKpis';
import { formatMonth } from '../../utils/salesMonths';
import { tr } from '../../utils/lazyLabels';
import { useCurrency } from '../../composables/useCurrency';
import SalesPlanKpiFormModal from './SalesPlanKpiFormModal.vue';

const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const list = useSalesPlanKpiList();
const formKpi = ref<SalesPlanKpi | null>(null);
const formOpen = ref(false);

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`salesKpis.kpis.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'code',
        get header() {
            return col('code');
        },
        width: 120,
        priority: 10,
        minWidth: 110,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'name',
        get header() {
            return col('name');
        },
        width: 140,
        priority: 9,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'factSource',
        get header() {
            return col('factSource');
        },
        width: 170,
        priority: 6,
        minWidth: 150,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'filters',
        get header() {
            return col('filters');
        },
        width: 170,
        priority: 5,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'validity',
        get header() {
            return col('validity');
        },
        width: 190,
        priority: 4,
        minWidth: 150,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
    {
        field: 'version',
        get header() {
            return col('version');
        },
        width: 100,
        priority: 2,
        minWidth: 80,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        width: 110,
        priority: 8,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    {
        field: 'actions',
        header: '',
        width: 130,
        priority: 7,
        minWidth: 120,
        align: 'end',
        filterConfig: NOT_FILTERED,
    },
];

type Row = {
    id: string;
    code: string;
    name: string;
    factSource: string;
    threshold: string | null;
    filters: string;
    validity: string;
    version: number;
    active: boolean;
    kpi: SalesPlanKpi;
};
const rows = computed<Row[]>(() =>
    list.visible.value.map(kpi => ({
        id: kpi.code,
        code: kpi.code,
        name: kpi.name,
        factSource: kpi.factSource
            ? t(`salesKpis.kpis.factSource.${kpi.factSource}`)
            : t('salesKpis.kpis.noFactSource'),
        threshold: thresholdText(kpi),
        filters: kpi.filters.length
            ? kpi.filters
                  .map(f => `${t(`salesKpis.dimension.${f.dimension}`)}: ${f.setName}`)
                  .join('; ')
            : '—',
        validity:
            kpi.validFrom || kpi.validTo
                ? `${kpi.validFrom ? formatMonth(kpi.validFrom) : '…'} – ${
                      kpi.validTo ? formatMonth(kpi.validTo) : t('salesKpis.members.open')
                  }`
                : t('salesKpis.kpis.always'),
        version: kpi.definitionVersion,
        active: kpi.active,
        kpi,
    })),
);

function thresholdText(kpi: SalesPlanKpi): string | null {
    const amount = kpi.count?.thresholdAmount;
    return amount
        ? t('salesPlanCount.threshold.line', { amount: formatMinorExact(Number(amount)) })
        : null;
}

const chips = computed<FilterChip[]>(() =>
    (['all', 'active', 'inactive'] as KpiView[]).map(key => ({
        key,
        label: t(`salesKpis.kpis.chips.${key}`),
        count: list.counts.value[key],
        countLoading: list.loading.value,
    })),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'plan-kpis-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: ['validity', 'version'],
        sort: [],
        filters: { search: '' },
        pageSize: 50,
    },
    { columns: COLUMNS, allowedFilterKeys: [], externallyOwned: { filterKeys: ['search'] } },
);
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== list.search.value) list.search.value = value;
    },
);

function openForm(kpi: SalesPlanKpi | null): void {
    formKpi.value = kpi;
    formOpen.value = true;
}
function saved(): void {
    formOpen.value = false;
    list.reload();
}
</script>

<template>
    <MvNotice v-if="list.actionFailed.value" variant="warning">{{
        t('salesKpis.kpis.actionFailed')
    }}</MvNotice>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="rows.length"
        :page="1"
        data-key="id"
        :row-height-px="64"
        :header-height-px="56"
        :search="{ filterKey: 'search', placeholder: t('salesKpis.kpis.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :empty-message="t('salesKpis.kpis.empty')"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('salesKpis.kpis.loadFailedTitle')"
                :message="t('salesKpis.kpis.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('salesKpis.kpis.empty') }}</template>
        </template>
        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.view.value"
                @select="list.view.value = $event as KpiView"
            />
        </template>
        <template #toolbar-end>
            <MvButton @click="openForm(null)">{{ t('salesKpis.kpis.create') }}</MvButton>
        </template>
        <template #cell-factSource="{ data }">
            <div class="kpi-fact">
                <span>{{ (data as Row).factSource }}</span>
                <span v-if="(data as Row).threshold" class="kpi-fact__threshold">{{
                    (data as Row).threshold
                }}</span>
            </div>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as Row).active ? 'success' : 'neutral'">{{
                t(`salesKpis.kpis.status.${(data as Row).active ? 'active' : 'inactive'}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-actions="{ data }">
            <div class="kpi-actions">
                <MvButton variant="secondary" size="sm" @click="openForm((data as Row).kpi)">{{
                    t('salesKpis.kpis.edit')
                }}</MvButton>
                <MvButton variant="ghost" size="sm" @click="list.toggleActive((data as Row).kpi)">{{
                    t(`salesKpis.kpis.${(data as Row).active ? 'deactivate' : 'activate'}`)
                }}</MvButton>
            </div>
        </template>
    </MvAdvancedDataTable>
    <SalesPlanKpiFormModal
        v-if="formOpen"
        :kpi="formKpi"
        @close="formOpen = false"
        @saved="saved"
    />
</template>

<style scoped>
.kpi-fact {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}
.kpi-fact__threshold {
    color: var(--app-text-grey);
    font-size: 12px;
}
.kpi-actions {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
}
</style>
