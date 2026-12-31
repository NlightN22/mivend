<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvPermissionButton,
    type AdvancedDataTableRowClickPayload,
    MvDateTimeCell,
    MvErrorState,
    MvStatusBadge,
    useDataTableState,
} from '@mivend/ui-kit';
import {
    BLANK_SALES_PLANS_FILTERS,
    restoreSalesPlansFilters,
    type SalesPlansListFilters,
    type SalesPlansSort,
} from '../../api/salesPlansList';
import { SALES_PLANS_URL_DEFAULTS } from '../../composables/salesPlansListUrl';
import type { TableViewState } from '../../composables/tableViewState';
import { useSalesPlanCapabilities } from '../../composables/useSalesPlanCapabilities';
import { withEntityOptions } from '../../api/entityFilters';
import TableViewsMenu from '../TableViewsMenu.vue';
import { SALES_PLANS_COLUMNS, SALES_PLANS_DEFAULT_HIDDEN } from './salesPlansColumns';
import { sortFromState, sortToState } from './salesPlansSort';
import type { SalesPlanRow } from './salesPlansRows';

const { t } = useI18n();

const props = defineProps<{
    rows: SalesPlanRow[];
    loading: boolean;
    failed: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    filters: SalesPlansListFilters;
    sort: SalesPlansSort;
    administratorId: string;
}>();

const emit = defineEmits<{
    'update:filters': [filters: SalesPlansListFilters];
    'update:sort': [sort: SalesPlansSort];
    'update:page': [page: number];
    'update:page-size': [size: number];
    'clear-filters': [];
    retry: [];
}>();

// Callers who do not read whole plans get no owner at all, so the column would be an empty strip.
const COLUMNS = SALES_PLANS_COLUMNS;
const shownColumns = computed(() =>
    withEntityOptions(
        props.rows.length && !props.rows.some(row => row.owner)
            ? COLUMNS.filter(column => column.field !== 'owner')
            : COLUMNS,
    ),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `sales-plans-list-v1:${props.administratorId}`,
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [...SALES_PLANS_DEFAULT_HIDDEN],
        sort: sortToState(props.sort, COLUMNS),
        filters: { search: props.filters.search },
        pageSize: props.pageSize,
    },
    {
        columns: COLUMNS,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);

tableState.value.sort = sortToState(props.sort, COLUMNS);

// The chips own `view`; the table never emits it, the parent merges it back in.
watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== props.filters.search) emit('update:filters', { ...props.filters, search });
    },
);
watch(
    () => tableState.value.sort,
    s => emit('update:sort', sortFromState(s, COLUMNS)),
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);
watch(
    () => props.pageSize,
    size => {
        tableState.value.pageSize = size;
    },
);
watch(
    () => props.filters.search,
    search => {
        if (search !== tableState.value.filters.search) tableState.value.filters.search = search;
    },
);

const openedWithLink = Object.keys(SALES_PLANS_URL_DEFAULTS).some(k => k in useRoute().query);

const router = useRouter();
const { canCreate, canCreateCompany } = useSalesPlanCapabilities();
function onRowClick(event: AdvancedDataTableRowClickPayload<SalesPlanRow>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/sales-plans/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function captureView(): TableViewState {
    return {
        filters: {
            search: props.filters.search,
            view: props.filters.view,
            conditions: props.filters.conditions,
        },
        sort: { ...props.sort },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}

function applyView(state: TableViewState): void {
    const fields = COLUMNS.map(c => c.field);
    const order = state.columnOrder.filter(f => fields.includes(f));
    tableState.value.columnOrder = [...order, ...fields.filter(f => !order.includes(f))];
    tableState.value.hiddenColumns = state.hiddenColumns.filter(
        f => fields.includes(f) && !COLUMNS.find(c => c.field === f)?.required,
    );
    const sort = sortToState(
        { field: state.sort.field as SalesPlansSort['field'], dir: state.sort.dir },
        COLUMNS,
    );
    tableState.value.sort = sort;
    emit('update:sort', sortFromState(sort, COLUMNS));
    emit('update:filters', restoreSalesPlansFilters(state.filters));
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="shownColumns"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="64"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('salesPlans.list.searchPlaceholder') }"
        :conditions="filters.conditions"
        :default-filters="{ search: BLANK_SALES_PLANS_FILTERS.search }"
        :empty-message="t('salesPlans.list.empty')"
        @update:conditions="emit('update:filters', { ...filters, conditions: $event })"
        @update:page="emit('update:page', $event)"
        @reset-page="emit('update:page', 1)"
        @clear-filters="emit('clear-filters')"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="failed"
                :title="t('salesPlans.list.loadFailedTitle')"
                :message="t('salesPlans.list.loadFailedMessage')"
                @retry="emit('retry')"
            />
            <template v-else>{{ loading ? '' : t('salesPlans.list.empty') }}</template>
        </template>

        <template #toolbar-start>
            <slot name="view-chips" />
        </template>

        <template #toolbar-end>
            <MvPermissionButton
                v-if="canCreate || canCreateCompany"
                variant="secondary"
                :allowed="canCreateCompany"
                :reason="t('salesPlans.list.createCompanyNoRight')"
                @click="router.push('/sales-plans/new-company')"
                >{{ t('salesPlans.list.createCompany') }}</MvPermissionButton
            >
            <MvButton v-if="canCreate" @click="router.push('/sales-plans/new')">{{
                t('salesPlans.list.create')
            }}</MvButton>
            <TableViewsMenu
                views-key="sales-plans"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-number="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/sales-plans/${(data as SalesPlanRow).id}`"
                >{{ (data as SalesPlanRow).number }}</RouterLink
            >
        </template>

        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="(data as SalesPlanRow).createdAt" />
        </template>

        <template #cell-department="{ data }">
            <span class="mv-cell-primary" :title="(data as SalesPlanRow).department">{{
                (data as SalesPlanRow).department
            }}</span>
        </template>

        <template #cell-owner="{ data }">
            <span class="mv-cell-meta">{{ (data as SalesPlanRow).owner }}</span>
        </template>

        <template #cell-status="{ data }">
            <MvStatusBadge clamp :variant="(data as SalesPlanRow).statusVariant">{{
                (data as SalesPlanRow).status
            }}</MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>
