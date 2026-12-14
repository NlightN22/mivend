<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import type { TerritoryCoverageState } from '../../composables/useTerritoryCoverage';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { buildUnassignedColumns } from './unassignedColumns';
import TerritoryClientCell from './TerritoryClientCell.vue';

const props = defineProps<{
    coverage: TerritoryCoverageState;
    administratorId: string;
}>();
const c = props.coverage;
const { t } = useI18n();

const baseColumns = buildUnassignedColumns();
const defaultSort = { field: 'daysWithout', dir: 'DESC' as const };
const columns = baseColumns;

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `territory-unassigned-v2:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(col => col.field),
        columnWidths: Object.fromEntries(baseColumns.map(col => [col.field, col.width])),
        hiddenColumns: [],
        sort: sortToState(c.sort.value, baseColumns),
        filters: { search: c.search.value },
        pageSize: c.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
tableState.value.sort = sortToState(c.sort.value, baseColumns);

watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== c.search.value) c.search.value = String(search);
    },
);
watch(
    () => tableState.value.sort,
    s => {
        c.sort.value = sortFromState(s, baseColumns, defaultSort);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        c.pageSize.value = size;
    },
);

const rows = computed(() =>
    c.items.value.map(item => ({
        id: item.id,
        name: item.name,
        partner: item.partner,
        group: item.groupName ?? '—',
        reason: t(`territories.coverage.reason.${item.reason}`),
        daysWithout: item.daysWithout,
    })),
);
type Row = (typeof rows.value)[number];

const router = useRouter();
function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const { partner, id } = event.row;
    void router.push(partner ? `/partners/${partner.id}` : `/customers/${id}`);
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="c.loading.value"
        :total-items="c.totalItems.value"
        :page="c.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('territories.coverage.searchPlaceholder') }"
        :conditions="c.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('territories.coverage.empty')"
        @update:conditions="c.conditions.value = $event"
        @update:page="c.page.value = $event"
        @row-click="onRowClick"
        @reset-page="c.page.value = 1"
        @clear-filters="
            c.conditions.value = [];
            c.search.value = '';
        "
    >
        <template #cell-name="{ data }">
            <TerritoryClientCell
                :partner="(data as Row).partner"
                :counterparty-id="(data as Row).id"
                :counterparty-name="(data as Row).name"
            />
        </template>
        <template #empty>
            <MvErrorState
                v-if="c.failed.value"
                :title="t('territories.coverage.loadFailedTitle')"
                :message="t('territories.coverage.loadFailedMessage')"
                :retry-label="t('common.retry')"
                @retry="c.reload"
            />
            <template v-else>{{ c.loading.value ? '' : t('territories.coverage.empty') }}</template>
        </template>
    </MvAdvancedDataTable>
</template>
