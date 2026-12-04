<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import { BLANK_UNCOVERED_FILTERS, type UncoveredFilters } from '../../api/productUncoveredList';
import { fetchUncoveredProducts, type UncoveredCustomer } from '../../api/territoryProductControl';
import type { ProductUncoveredState, UncoveredSort } from '../../composables/useProductUncovered';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { useSalesChannelFilterOptions } from '../../composables/useSalesChannelFilterOptions';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildProductUncoveredColumns } from './productUncoveredColumns';
import TerritoryProductListDialog from './TerritoryProductListDialog.vue';

const props = defineProps<{ state: ProductUncoveredState; administratorId: string }>();
const s = props.state;
const { t } = useI18n();

const baseColumns = buildProductUncoveredColumns();
const defaultSort: UncoveredSort = { field: 'uncovered', dir: 'DESC' };
const channelOptions = useSalesChannelFilterOptions();
const columns = computed(() =>
    baseColumns.map(column =>
        column.field === 'channel' ? { ...column, filterOptions: channelOptions.value } : column,
    ),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `territory-uncovered-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(col => col.field),
        columnWidths: Object.fromEntries(baseColumns.map(col => [col.field, col.width])),
        hiddenColumns: [],
        sort: sortToState(s.sort.value, baseColumns),
        filters: { search: s.filters.value.search },
        pageSize: s.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
tableState.value.sort = sortToState(s.sort.value, baseColumns);

function update(next: Partial<UncoveredFilters>): void {
    s.filters.value = { ...s.filters.value, ...next };
}
watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== s.filters.value.search) update({ search: String(search) });
    },
);
watch(
    () => s.filters.value.search,
    search => {
        if (search !== tableState.value.filters.search) tableState.value.filters.search = search;
    },
);
watch(
    () => tableState.value.sort,
    next => {
        s.sort.value = sortFromState(next, baseColumns, defaultSort);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        s.pageSize.value = size;
    },
);

const rows = computed(() =>
    s.items.value.map(item => ({
        id: `${item.counterpartyId}:${item.channelId}`,
        name: item.counterpartyName,
        channel: item.channelName,
        products: item.uncoveredProducts,
        customer: item,
    })),
);
type Row = (typeof rows.value)[number];

const drill = ref<UncoveredCustomer | null>(null);
const loadDrill = (page: { search: string; skip: number; take: number }) =>
    fetchUncoveredProducts(drill.value as UncoveredCustomer, page);
const onRowClick = (event: AdvancedDataTableRowClickPayload<Row>): void => {
    drill.value = event.row.customer;
};

const openedWithLink = ['usearch', 'ufilters', 'usortField', 'upageSize'].some(
    k => k in useRoute().query,
);
function captureView(): TableViewState {
    return {
        filters: { ...s.filters.value, view: 'all' },
        sort: { ...s.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort as unknown as UncoveredSort, baseColumns);
    tableState.value.sort = sort;
    s.sort.value = sortFromState(sort, baseColumns, defaultSort);
    s.filters.value = {
        ...BLANK_UNCOVERED_FILTERS,
        search: state.filters.search,
        conditions: state.filters.conditions,
    };
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="s.loading.value"
        :total-items="s.totalItems.value"
        :page="s.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('territoryProduct.uncovered.search') }"
        :conditions="s.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="t('territoryProduct.uncovered.empty')"
        @update:conditions="update({ conditions: $event })"
        @update:page="s.page.value = $event"
        @reset-page="s.page.value = 1"
        @clear-filters="s.filters.value = { ...BLANK_UNCOVERED_FILTERS }"
        @row-click="onRowClick"
    >
        <template #cell-name="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/customers/${(data as Row).customer.counterpartyId}`"
                @click.stop
                >{{ (data as Row).name }}</RouterLink
            >
        </template>
        <template #empty>
            <MvErrorState
                v-if="s.failed.value"
                :title="t('territoryProduct.uncovered.failedTitle')"
                :message="t('territoryProduct.uncovered.failedMessage')"
                @retry="s.reload"
            />
            <template v-else>{{
                s.loading.value ? '' : t('territoryProduct.uncovered.noMatch')
            }}</template>
        </template>
        <template #toolbar-end>
            <TableViewsMenu
                views-key="territory-uncovered"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>
    </MvAdvancedDataTable>
    <TerritoryProductListDialog
        v-if="drill"
        :title="t('territoryProduct.uncovered.drillTitle', { customer: drill.counterpartyName })"
        :load="loadDrill"
        @close="drill = null"
    />
</template>
