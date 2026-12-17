<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvDateRangeField,
    MvErrorState,
    MvNotice,
    MvSelect,
    useDataTableState,
} from '@mivend/ui-kit';
import { DISCOUNT_DIMENSIONS } from '../../api/discountBonus';
import { useAnalyticsGroupKinds } from '../../composables/useAnalyticsGroupKinds';
import { useDiscountBonusReport } from '../../composables/useDiscountBonusReport';
import { activeTag } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';
import AnalyticsExportButton from './AnalyticsExportButton.vue';
import { exportCsv, exportFileName } from './analyticsExport';
import { buildDiscountColumns, buildDiscountFilterColumns } from './discountBonusColumns';
import {
    DISCOUNT_AMOUNT_FIELDS,
    formatDiscountRow,
    toDiscountRows,
    toTotalRow,
    type DiscountBonusTableRow,
} from './discountBonusTable';
import { pageOf, searchRows, sortRows } from './orderAnalyticsTable';

const props = defineProps<{ urlPrefix?: string; storageKey: string }>();
const { t } = useI18n();
const auth = useAuthStore();
const seesPartners = computed(() => auth.hasPermission('ReadPartners'));

const report = useDiscountBonusReport(props.urlPrefix);
const { filters } = report;
const withDiscounts = computed(() => report.discountsState.value === 'OK');
const baseColumns = buildDiscountColumns(true);
const columns = computed(() => buildDiscountColumns(withDiscounts.value));
const groupKinds = useAnalyticsGroupKinds();
const filterColumns = computed(() =>
    buildDiscountFilterColumns(groupKinds.value, seesPartners.value),
);
const dimensions = computed(() =>
    DISCOUNT_DIMENSIONS.filter(d => d !== 'PARTNER' || seesPartners.value).map(value => ({
        value,
        label: t(`analytics.discounts.dimensions.${value}`),
    })),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; title: string }>(
    props.storageKey,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { title: '' },
        pageSize: 20,
    },
    { columns: baseColumns, allowedFilterKeys: ['title'] },
);
const page = ref(1);

const allRows = computed(() =>
    toDiscountRows(
        report.rows.value,
        t('analytics.discounts.notSpecified'),
        t('analytics.discounts.withoutPartner'),
    ),
);
const matching = computed(() =>
    sortRows<DiscountBonusTableRow>(
        searchRows(allRows.value as never, String(tableState.value.filters.title ?? '')) as never,
        tableState.value.sort[0],
        DISCOUNT_AMOUNT_FIELDS,
    ),
);
const totalRow = computed(() =>
    report.total.value ? toTotalRow(report.total.value, t('analytics.discounts.total')) : null,
);
const rows = computed(() =>
    [
        ...pageOf(matching.value, page.value, tableState.value.pageSize),
        ...(totalRow.value ? [totalRow.value] : []),
    ].map(row => formatDiscountRow(row, activeTag())),
);

const buildExport = (): string =>
    exportCsv(
        columns.value.map(c => ({ field: c.field, header: c.header })),
        [...matching.value, ...(totalRow.value ? [totalRow.value] : [])],
        DISCOUNT_AMOUNT_FIELDS,
        report.limited.value ? [t('analytics.discounts.limited')] : [],
    );

watch([() => tableState.value.filters.title, () => tableState.value.pageSize, report.rows], () => {
    page.value = 1;
});
</script>

<template>
    <div class="discount-report">
        <div class="discount-report__controls">
            <MvDateRangeField
                v-model:from="filters.from"
                v-model:to="filters.to"
                :presets="['last30', 'thisMonth', 'prevMonth', 'last90']"
            />
            <label class="discount-report__control">
                <span>{{ t('analytics.discounts.dimension') }}</span>
                <MvSelect v-model="filters.dimension" :options="dimensions" />
            </label>
            <AnalyticsExportButton
                :disabled="matching.length === 0"
                :filename="exportFileName('discounts-bonuses', filters.from, filters.to)"
                :build="buildExport"
            />
        </div>

        <MvNotice v-if="!report.periodValid.value" variant="warning">
            {{ t('analytics.discounts.invalidPeriod') }}
        </MvNotice>
        <MvNotice v-else-if="report.state.value !== 'OK'" variant="warning">
            {{ t(`analytics.discounts.states.${report.state.value}`) }}
        </MvNotice>
        <MvNotice v-else-if="report.limited.value" variant="info">
            {{ t('analytics.discounts.limited') }}
        </MvNotice>
        <MvNotice
            v-if="report.state.value === 'OK' && report.discountsState.value === 'NOT_CONFIGURED'"
            variant="info"
            data-testid="discounts-not-configured"
        >
            {{ t('analytics.discounts.discountsNotConfigured') }}
        </MvNotice>
        <MvNotice
            v-if="report.discountsState.value === 'UNAVAILABLE'"
            variant="warning"
            data-testid="discounts-unavailable"
        >
            {{ t('analytics.discounts.discountsUnavailable') }}
        </MvNotice>
        <MvNotice
            v-if="report.state.value === 'OK' && report.otherCurrencyRows.value > 0"
            variant="warning"
            data-testid="discounts-other-currency"
        >
            {{ t('analytics.discounts.otherCurrency', { count: report.otherCurrencyRows.value }) }}
        </MvNotice>
        <MvNotice
            v-if="report.state.value === 'OK' && report.timedOut.value"
            variant="warning"
            data-testid="discounts-timed-out"
        >
            {{ t('analytics.discounts.timedOut') }}
        </MvNotice>
        <MvNotice
            v-if="report.state.value === 'OK' && report.discountLinesUnknown.value > 0"
            variant="info"
            data-testid="discounts-lines-unknown"
        >
            {{
                t('analytics.discounts.linesUnknown', { count: report.discountLinesUnknown.value })
            }}
        </MvNotice>
        <MvNotice variant="info" data-testid="discounts-revenue-note">
            {{ t('analytics.discounts.revenueNote') }}
        </MvNotice>
        <p class="discount-report__basis">{{ t('analytics.discounts.basis') }}</p>

        <MvAdvancedDataTable
            v-model:table-state="tableState"
            v-model:conditions="report.conditions.value"
            :extra-filter-columns="filterColumns"
            :columns="columns"
            :rows="rows"
            :loading="report.loading.value"
            :total-items="matching.length"
            :page="page"
            data-key="key"
            :row-height-px="56"
            :header-height-px="65"
            :search="{
                filterKey: 'title',
                placeholder: t('analytics.discounts.searchPlaceholder'),
            }"
            :default-filters="{ title: '' }"
            :empty-message="t('analytics.discounts.empty')"
            @update:page="page = $event"
            @reset-page="page = 1"
        >
            <template #empty>
                <MvErrorState
                    :retry-label="t('common.retry')"
                    v-if="report.failed.value"
                    :title="t('analytics.discounts.loadFailedTitle')"
                    :message="t('analytics.discounts.loadFailedMessage')"
                    @retry="report.reload"
                />
                <template v-else>{{
                    report.loading.value ? '' : t('analytics.discounts.empty')
                }}</template>
            </template>
        </MvAdvancedDataTable>
    </div>
</template>

<style scoped>
.discount-report {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.discount-report__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px 16px;
}

.discount-report__control {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.discount-report__basis {
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
