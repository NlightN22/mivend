<script setup lang="ts" generic="R">
import { computed, useSlots, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { withEntityOptions } from '../../api/entityFilters';
import type { TableViewState } from '../../composables/tableViewState';
import type { FrozenListState, FrozenSort } from '../../composables/useFrozenList';
import TableViewsMenu from '../TableViewsMenu.vue';

const props = defineProps<{
    state: FrozenListState<R>;
    columns: AdvancedDataTableColumn[];
    rows: Array<{ id: string }>;
    totalItems: number;
    viewsKey: string;
    searchPlaceholder: string;
    emptyText: string;
}>();
const s = props.state;
defineSlots<{ [name: `cell-${string}`]: (props: { data: unknown }) => unknown }>();
const slots = useSlots();
const cellSlots = Object.keys(slots).filter((name): name is `cell-${string}` =>
    name.startsWith('cell-'),
);
const authStore = useAuthStore();
const administratorId = authStore.administrator?.id ?? 'anonymous';
const base = s.columns;
const shownColumns = computed(() => withEntityOptions(props.columns));

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `${props.viewsKey}-v1:${administratorId}`,
    {
        columnOrder: base.map(c => c.field),
        columnWidths: Object.fromEntries(base.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: sortToState(s.sort.value, base),
        filters: { search: s.filters.value.search },
        pageSize: s.pageSize.value,
    },
    {
        columns: base,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
tableState.value.sort = sortToState(s.sort.value, base);

watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== s.filters.value.search) {
            s.filters.value = { ...s.filters.value, search: String(search) };
        }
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
        const sorted = sortFromState(next, base, s.defaultSort) as FrozenSort;
        if (sorted.field !== s.sort.value.field || sorted.dir !== s.sort.value.dir) {
            s.sort.value = sorted;
        }
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        s.pageSize.value = size;
    },
);

const openedWithLink = ['search', 'filters', 'sortField', 'pageSize'].some(
    key => `${s.urlPrefix}${key}` in useRoute().query,
);
const captureView = (): TableViewState => ({
    filters: { ...s.filters.value, view: 'all' },
    sort: { ...s.sort.value },
    columnOrder: [...tableState.value.columnOrder],
    hiddenColumns: [...tableState.value.hiddenColumns],
});
function applyView(view: TableViewState): void {
    tableState.value.sort = sortToState(view.sort, base);
    s.sort.value = sortFromState(tableState.value.sort, base, s.defaultSort) as FrozenSort;
    s.filters.value = { search: view.filters.search, conditions: view.filters.conditions };
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="shownColumns"
        :rows="rows"
        :loading="s.loading.value"
        :total-items="totalItems"
        :page="s.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: searchPlaceholder }"
        :conditions="s.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        @update:conditions="s.filters.value = { ...s.filters.value, conditions: $event }"
        @update:page="s.page.value = $event"
        @reset-page="s.page.value = 1"
        @clear-filters="s.filters.value = { search: '', conditions: [] }"
    >
        <template v-for="name in cellSlots" :key="name" #[name]="slotProps">
            <slot :name="name" v-bind="slotProps" />
        </template>
        <template #empty>
            <MvErrorState
                :retry-label="$t('common.retry')"
                v-if="s.failed.value"
                :title="$t('salesPlanFrozen.loadFailedTitle')"
                :message="$t('salesPlanFrozen.loadFailedMessage')"
                @retry="s.reload"
            />
            <template v-else>{{ s.loading.value ? '' : emptyText }}</template>
        </template>
        <template #toolbar-end>
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>
    </MvAdvancedDataTable>
</template>
