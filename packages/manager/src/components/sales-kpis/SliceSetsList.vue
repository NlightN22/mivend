<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvDateTimeCell,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    type AdvancedDataTableRowClickPayload,
    type FilterChip,
} from '@mivend/ui-kit';
import { useSliceSetsList } from '../../composables/useSliceSetsList';
import { SLICE_DIMENSIONS, type SliceSet } from '../../api/salesSlices';
import { tr } from '../../utils/lazyLabels';
import { BADGE_VARIANT, sliceSetBadge, type SliceSetBadge } from '../../utils/sliceSetState';
import SliceSetCreateModal from './SliceSetCreateModal.vue';

const { t } = useI18n();
const router = useRouter();
const list = useSliceSetsList();
const creating = ref(false);

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`salesKpis.sets.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'code',
        get header() {
            return col('code');
        },
        width: 170,
        priority: 10,
        minWidth: 130,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'name',
        get header() {
            return col('name');
        },
        width: 200,
        priority: 9,
        minWidth: 130,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'dimension',
        get header() {
            return col('dimension');
        },
        width: 150,
        priority: 8,
        minWidth: 120,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    {
        field: 'state',
        get header() {
            return col('state');
        },
        width: 150,
        priority: 8,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'members',
        get header() {
            return col('members');
        },
        width: 110,
        priority: 7,
        minWidth: 90,
        align: 'end',
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'createdAt',
        get header() {
            return col('createdAt');
        },
        width: 130,
        priority: 3,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
];

type Row = {
    id: string;
    code: string;
    name: string;
    dimension: string;
    state: SliceSetBadge;
    members: string;
    createdAt: string;
};
const rows = computed<Row[]>(() =>
    list.items.value.map((item: SliceSet) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        dimension: t(`salesKpis.dimension.${item.dimension}`),
        state: sliceSetBadge(item),
        members:
            item.dimension === 'product'
                ? t('salesKpis.rules.count', { count: item.activeRuleCount })
                : t('salesKpis.sets.memberCount', { count: item.activeMemberCount }),
        createdAt: item.createdAt,
    })),
);

const chips = computed<FilterChip[]>(() => [
    { key: '', label: t('salesKpis.sets.all') },
    ...SLICE_DIMENSIONS.map(d => ({ key: d, label: t(`salesKpis.dimension.${d}`) })),
]);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'slice-sets-list-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: ['createdAt'],
        sort: [],
        filters: { search: list.search.value },
        pageSize: list.pageSize.value,
    },
    {
        columns: COLUMNS,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== list.search.value) list.search.value = value;
    },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

function open(code: string): void {
    void router.push(`/planning/slice-sets/${encodeURIComponent(code)}`);
}
function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    open(event.row.code);
}
function onCreated(code: string): void {
    creating.value = false;
    open(code);
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="56"
        :search="{ filterKey: 'search', placeholder: t('salesKpis.sets.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :empty-message="t('salesKpis.sets.empty')"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('salesKpis.sets.loadFailedTitle')"
                :message="t('salesKpis.sets.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('salesKpis.sets.empty') }}</template>
        </template>
        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.dimension.value"
                @select="list.dimension.value = $event as typeof list.dimension.value"
            />
        </template>
        <template #toolbar-end>
            <MvButton @click="creating = true">{{ t('salesKpis.sets.create') }}</MvButton>
        </template>
        <template #cell-code="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/planning/slice-sets/${encodeURIComponent((data as Row).code)}`"
                >{{ (data as Row).code }}</RouterLink
            >
        </template>
        <template #cell-dimension="{ data }">
            <MvStatusBadge clamp>{{ (data as Row).dimension }}</MvStatusBadge>
        </template>
        <template #cell-state="{ data }">
            <MvStatusBadge :variant="BADGE_VARIANT[(data as Row).state]" clamp>{{
                t(`salesKpis.sets.state.${(data as Row).state}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-members="{ data }">{{ (data as Row).members }}</template>
        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="(data as Row).createdAt" />
        </template>
    </MvAdvancedDataTable>
    <SliceSetCreateModal v-if="creating" @close="creating = false" @created="onCreated" />
</template>
