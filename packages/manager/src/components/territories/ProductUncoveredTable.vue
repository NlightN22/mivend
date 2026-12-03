<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvAdvancedDataTable, MvButton, MvErrorState, useDataTableState } from '@mivend/ui-kit';
import { fetchUncoveredProducts, type UncoveredCustomer } from '../../api/territoryProductControl';
import type { ProductUncoveredState } from '../../composables/useProductUncovered';
import { buildProductUncoveredColumns } from './productUncoveredColumns';
import TerritoryProductListDialog from './TerritoryProductListDialog.vue';

const props = defineProps<{ state: ProductUncoveredState; administratorId: string }>();
const s = props.state;
const { t } = useI18n();

const columns = buildProductUncoveredColumns();
const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `territory-uncovered-v1:${props.administratorId}`,
    {
        columnOrder: columns.map(col => col.field),
        columnWidths: Object.fromEntries(columns.map(col => [col.field, col.width])),
        hiddenColumns: [],
        sort: [],
        filters: { search: s.search.value },
        pageSize: s.pageSize.value,
    },
    {
        columns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== s.search.value) s.search.value = String(value);
    },
);
watch(
    () => tableState.value.pageSize,
    size => {
        s.pageSize.value = size;
    },
);

interface Row {
    customer: UncoveredCustomer;
    products: number;
}
const rowOf = (data: unknown): Row => data as Row;
const drill = ref<UncoveredCustomer | null>(null);
const loadDrill = (page: { search: string; skip: number; take: number }) =>
    fetchUncoveredProducts(drill.value as UncoveredCustomer, page);
const rows = computed(() =>
    s.items.value.map(item => ({
        id: `${item.counterpartyId}:${item.channelId}`,
        name: item.counterpartyName,
        channel: item.channelName,
        products: item.uncoveredProducts,
        customer: item,
    })),
);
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
        :default-filters="{ search: '' }"
        :empty-message="t('territoryProduct.uncovered.empty')"
        @update:page="s.page.value = $event"
        @reset-page="s.page.value = 1"
        @clear-filters="s.search.value = ''"
    >
        <template #cell-products="{ data }">
            <MvButton variant="ghost" @click="drill = rowOf(data).customer">
                {{ rowOf(data).products }}
            </MvButton>
        </template>
        <template #empty>
            <MvErrorState
                v-if="s.failed.value"
                :title="t('territoryProduct.uncovered.failedTitle')"
                :message="t('territoryProduct.uncovered.failedMessage')"
                @retry="s.reload"
            />
            <template v-else>{{
                s.loading.value ? '' : t('territoryProduct.uncovered.empty')
            }}</template>
        </template>
    </MvAdvancedDataTable>
    <TerritoryProductListDialog
        v-if="drill"
        :title="t('territoryProduct.uncovered.drillTitle', { customer: drill.counterpartyName })"
        :load="loadDrill"
        @close="drill = null"
    />
</template>
