<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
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
import { useAuthStore } from '../../stores/auth';
import { usePlanningModelList, type ModelView } from '../../composables/usePlanningModelList';
import type { PlanningModel } from '../../api/planningModels';
import {
    dimensionLabel,
    granularityLabel,
    kindLabel,
    policyLabel,
} from '../../utils/planningModelLabels';
import { tr } from '../../utils/lazyLabels';
import PlanningModelCreateModal from './PlanningModelCreateModal.vue';

const { t } = useI18n();
const router = useRouter();
const list = usePlanningModelList();
const canManage = computed(() => useAuthStore().hasPermission('ManageSalesPlanKpis'));
const createOpen = ref(false);

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`planningModels.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'name',
        get header() {
            return col('name');
        },
        width: 220,
        priority: 10,
        minWidth: 140,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'kind',
        get header() {
            return col('kind');
        },
        width: 180,
        priority: 9,
        minWidth: 130,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'granularity',
        get header() {
            return col('granularity');
        },
        width: 120,
        priority: 6,
        minWidth: 90,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
    {
        field: 'policy',
        get header() {
            return col('policy');
        },
        width: 150,
        priority: 6,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
        mobile: { hidden: true },
    },
    {
        field: 'dimensions',
        get header() {
            return col('dimensions');
        },
        width: 320,
        priority: 8,
        minWidth: 180,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        width: 160,
        priority: 7,
        minWidth: 110,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    {
        field: 'actions',
        header: '',
        width: 130,
        priority: 5,
        minWidth: 110,
        align: 'end',
        filterConfig: NOT_FILTERED,
    },
];

type Row = {
    id: string;
    name: string;
    kind: string;
    granularity: string;
    policy: string;
    dimensions: string;
    system: boolean;
    active: boolean;
    model: PlanningModel;
};
const rows = computed<Row[]>(() =>
    list.visible.value.map(model => ({
        id: model.id,
        name: model.name,
        kind: kindLabel(model.kindCode, model.kindCode),
        granularity: granularityLabel(model.granularity),
        policy: policyLabel(model.compositionPolicy),
        dimensions: model.dimensions.map(d => dimensionLabel(d.dimension, d.name)).join(' · '),
        system: model.system,
        active: model.active,
        model,
    })),
);

const chips = computed<FilterChip[]>(() =>
    (['all', 'active', 'inactive'] as ModelView[]).map(key => ({
        key,
        label: t(`planningModels.chips.${key}`),
        count: list.counts.value[key],
        countLoading: list.loading.value,
    })),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'planning-models-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [],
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

function created(id: string): void {
    createOpen.value = false;
    void router.push(`/planning/models/${id}`);
}
</script>

<template>
    <MvNotice v-if="list.actionFailed.value" variant="warning">{{
        t('planningModels.actionFailed')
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
        :search="{ filterKey: 'search', placeholder: t('planningModels.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :empty-message="t('planningModels.empty')"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :retry-label="t('common.retry')"
                :title="t('planningModels.loadFailedTitle')"
                :message="t('planningModels.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('planningModels.empty') }}</template>
        </template>
        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.view.value"
                @select="list.view.value = $event as ModelView"
            />
        </template>
        <template v-if="canManage" #toolbar-end>
            <MvButton @click="createOpen = true">{{ t('planningModels.create') }}</MvButton>
        </template>
        <template #cell-name="{ data }">
            <RouterLink class="model-name" :to="`/planning/models/${(data as Row).id}`">{{
                (data as Row).name
            }}</RouterLink>
        </template>
        <template #cell-status="{ data }">
            <div class="model-status">
                <MvStatusBadge :variant="(data as Row).active ? 'success' : 'neutral'">{{
                    t(`planningModels.status.${(data as Row).active ? 'active' : 'inactive'}`)
                }}</MvStatusBadge>
                <MvStatusBadge v-if="(data as Row).system" variant="info">{{
                    t('planningModels.system')
                }}</MvStatusBadge>
            </div>
        </template>
        <template #cell-actions="{ data }">
            <MvButton
                v-if="canManage && !(data as Row).system"
                variant="ghost"
                size="sm"
                @click.stop="list.toggleActive((data as Row).model)"
                >{{
                    t(`planningModels.${(data as Row).active ? 'deactivate' : 'activate'}`)
                }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
    <PlanningModelCreateModal v-if="createOpen" @close="createOpen = false" @created="created" />
</template>

<style scoped>
.model-name {
    color: inherit;
    font-weight: 600;
    text-decoration: none;
}
.model-status {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
</style>
