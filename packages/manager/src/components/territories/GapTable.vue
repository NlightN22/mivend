<script setup lang="ts" generic="Row extends { id: string }">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { withEntityOptions } from '../../api/entityFilters';
import type { GapListState, GapSort } from '../../composables/useGapList';

const props = defineProps<{
    state: GapListState<unknown>;
    columns: AdvancedDataTableColumn[];
    rows: Row[];
    stateKey: string;
    defaultSort: GapSort;
    emptyMessage: string;
    failedTitle: string;
}>();
defineSlots<Record<string, (props: { data: Row }) => unknown>>();
const s = props.state;
const rowSlot = (slot: unknown): { data: Row } => slot as { data: Row };
const { t } = useI18n();
const columns = computed(() => withEntityOptions(props.columns));

const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    props.stateKey,
    {
        columnOrder: props.columns.map(col => col.field),
        columnWidths: Object.fromEntries(props.columns.map(col => [col.field, col.width])),
        hiddenColumns: [],
        sort: sortToState(s.sort.value, props.columns),
        filters: {},
        pageSize: s.pageSize.value,
    },
    {
        columns: props.columns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: [] },
    },
);
tableState.value.sort = sortToState(s.sort.value, props.columns);
watch(
    () => tableState.value.sort,
    next => {
        s.sort.value = sortFromState(next, props.columns, props.defaultSort);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        s.pageSize.value = size;
    },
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
        :default-filters="{}"
        :row-height-px="56"
        :header-height-px="65"
        :conditions="s.conditions.value"
        :empty-message="emptyMessage"
        @update:conditions="s.conditions.value = $event"
        @update:page="s.page.value = $event"
        @reset-page="s.page.value = 1"
        @clear-filters="s.conditions.value = []"
    >
        <template v-for="(_, name) in $slots" #[name]="slotData" :key="name">
            <slot :name="name" v-bind="rowSlot(slotData)" />
        </template>
        <template #empty>
            <MvErrorState
                v-if="s.failed.value"
                :retry-label="t('common.retry')"
                :title="failedTitle"
                :message="t('territoryGaps.failedMessage')"
                @retry="s.reload"
            />
            <template v-else>{{ s.loading.value ? '' : t('territoryGaps.noMatch') }}</template>
        </template>
    </MvAdvancedDataTable>
</template>
