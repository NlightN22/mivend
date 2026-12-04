<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
    type FilterChip,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    BLANK_TERRITORIES_FILTERS,
    TERRITORY_VIEWS,
    type TerritoriesFilters,
} from '../../api/territoriesList';
import { TERRITORY_STATUS_VARIANT, territoryStatusKey } from '../../api/territories';
import type { TerritoriesListState, TerritoriesSort } from '../../composables/useTerritoriesList';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { useDepartmentFilterOptions } from '../../composables/useDepartmentFilterOptions';
import { useSalesChannelFilterOptions } from '../../composables/useSalesChannelFilterOptions';
import { useTerritoryFilterPeople } from '../../composables/useTerritoryFilterPeople';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildTerritoryColumns } from './territoriesColumns';

const props = defineProps<{ list: TerritoriesListState; administratorId: string }>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();
const authStore = useAuthStore();

const baseColumns = buildTerritoryColumns();
const defaultSort: TerritoriesSort = { field: 'name', dir: 'ASC' };
const departmentOptions = useDepartmentFilterOptions();
const people = useTerritoryFilterPeople();
const channelOptions = useSalesChannelFilterOptions();
const columns = computed(() =>
    baseColumns.map(column =>
        column.field === 'department'
            ? { ...column, filterOptions: departmentOptions.value }
            : column.field === 'salesChannel'
              ? { ...column, filterOptions: channelOptions.value }
              : column.field === 'head'
                ? { ...column, filterOptions: people.value.heads }
                : column.field === 'assignee'
                  ? { ...column, filterOptions: people.value.assignees }
                  : column,
    ),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `territories-list-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: sortToState(list.sort.value, baseColumns),
        filters: { search: list.filters.value.search },
        pageSize: list.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
tableState.value.sort = sortToState(list.sort.value, baseColumns);

function update(next: Partial<TerritoriesFilters>): void {
    list.filters.value = { ...list.filters.value, ...next };
}
watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== list.filters.value.search) update({ search: String(search) });
    },
);
watch(
    () => list.filters.value.search,
    search => {
        if (search !== tableState.value.filters.search) tableState.value.filters.search = search;
    },
);
watch(
    () => tableState.value.sort,
    s => {
        list.sort.value = sortFromState(s, baseColumns, defaultSort);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

const departmentName = (erpId: string): string =>
    departmentOptions.value.find(o => o.value === erpId)?.label ?? erpId;
const personName = (id: string | null, name: string | null): string => (id ? name || `#${id}` : '');

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        name: item.name,
        department: departmentName(item.departmentErpId),
        salesChannel: item.channelName,
        status: territoryStatusKey(item.status),
        type: item.type === 'product' ? 'product' : 'primary',
        head: personName(item.headAdministratorId, item.headName),
        assignee: personName(item.currentAssigneeId, item.currentAssigneeName),
        members: item.currentMemberCount,
    })),
);
type Row = (typeof rows.value)[number];

const chips = computed<FilterChip[]>(() =>
    TERRITORY_VIEWS.map(v => ({
        key: v.key,
        label: t(`territories.list.views.${v.key}`),
        variant: v.key === 'all' ? undefined : TERRITORY_STATUS_VARIANT[v.key],
        count: list.viewCounts.value?.[v.key],
        countLoading: list.viewCounts.value === null,
    })),
);

const canCreate = computed(() => authStore.hasPermission('EditTerritories'));
const openedWithLink = ['tsearch', 'tview', 'tfilters', 'tsortField', 'tpageSize'].some(
    k => k in useRoute().query,
);

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/territories/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function captureView(): TableViewState {
    return {
        filters: { ...list.filters.value },
        sort: { ...list.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort as unknown as TerritoriesSort, baseColumns);
    tableState.value.sort = sort;
    list.sort.value = sortFromState(sort, baseColumns, defaultSort);
    list.filters.value = { ...BLANK_TERRITORIES_FILTERS, ...state.filters };
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('territories.list.searchPlaceholder') }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="t('territories.list.empty')"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_TERRITORIES_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="t('territories.list.loadFailedTitle')"
                :message="t('territories.list.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{
                list.loading.value ? '' : t('territories.list.noMatch')
            }}</template>
        </template>

        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.filters.value.view"
                @select="update({ view: $event })"
            />
        </template>

        <template #toolbar-end>
            <MvButton v-if="canCreate" @click="router.push('/territories/new')">{{
                t('territories.list.create')
            }}</MvButton>
            <TableViewsMenu
                views-key="territories"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-type="{ data }">{{ t(`territories.type.${(data as Row).type}`) }}</template>
        <template #cell-head="{ data }">{{ (data as Row).head || '—' }}</template>
        <template #cell-assignee="{ data }">{{ (data as Row).assignee || '—' }}</template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="TERRITORY_STATUS_VARIANT[(data as Row).status]">{{
                t(`territories.status.${(data as Row).status}`)
            }}</MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>
