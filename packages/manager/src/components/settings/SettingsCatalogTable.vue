<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvFilterChips,
    useDataTableState,
    type AdvancedDataTableColumn,
    type FilterChip,
} from '@mivend/ui-kit';

const props = defineProps<{
    storageKey: string;
    columns: AdvancedDataTableColumn[];
    hiddenByDefault: string[];
    rows: Array<Record<string, unknown>>;
    chips: FilterChip[];
    loading: boolean;
    failed: boolean;
    searchPlaceholder: string;
}>();
const search = defineModel<string>('search', { required: true });
const view = defineModel<string>('view', { required: true });
const emit = defineEmits<{ retry: []; open: [id: string] }>();

const { t } = useI18n();
const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    props.storageKey,
    {
        columnOrder: props.columns.map(c => c.field),
        columnWidths: Object.fromEntries(props.columns.map(c => [c.field, c.width])),
        hiddenColumns: props.hiddenByDefault,
        sort: [],
        filters: { search: search.value },
        pageSize: 50,
    },
    { columns: props.columns, allowedFilterKeys: [], externallyOwned: { filterKeys: ['search'] } },
);
watch(search, value => {
    tableState.value.filters.search = value;
});
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== search.value) search.value = value;
    },
);

const emptyText = computed(() => (props.loading ? '' : t('settingsCommercial.empty')));
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="loading"
        :total-items="rows.length"
        :page="1"
        data-key="id"
        :row-height-px="56"
        :header-height-px="56"
        :search="{ filterKey: 'search', placeholder: searchPlaceholder }"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        @row-click="emit('open', String($event.row.id))"
    >
        <template #empty>
            <MvErrorState
                v-if="failed"
                :title="t('settingsCommercial.loadFailedTitle')"
                :message="t('settingsCommercial.loadFailedMessage')"
                :retry-label="t('common.retry')"
                @retry="emit('retry')"
            />
            <template v-else>{{ emptyText }}</template>
        </template>
        <template #toolbar-start>
            <MvFilterChips :chips="chips" :active="view" @select="view = String($event)" />
        </template>
    </MvAdvancedDataTable>
</template>
