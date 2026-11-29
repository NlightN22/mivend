<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvDateTimeCell,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    formatDocumentNumber,
    useDataTableState,
    type FilterChip,
} from '@mivend/ui-kit';
import {
    BLANK_EXTERNAL_FILTERS,
    EXTERNAL_STATE_VARIANT,
    EXTERNAL_VIEWS,
    externalDocumentPath,
    externalStateLabelKey,
    externalTypeLabelKey,
    type ExternalApprovalItem,
    type ExternalApprovalsFilters,
} from '../../api/externalApprovalList';
import type {
    ExternalApprovalsListState,
    ExternalSort,
} from '../../composables/useExternalApprovalsList';
import type { TableViewState } from '../../composables/tableViewState';
import { sortFromState, sortToState } from '../orders/ordersTableFilters';
import TableViewsMenu from '../TableViewsMenu.vue';
import ApprovalServiceLink from './ApprovalServiceLink.vue';
import { buildExternalColumns } from './externalApprovalsColumns';

const props = defineProps<{ list: ExternalApprovalsListState; administratorId: string }>();
const list = props.list;
const { t } = useI18n();

const columns = computed(() => buildExternalColumns());
const baseColumns = buildExternalColumns();

const { state: tableState } = useDataTableState<{ [key: string]: unknown; documentNumber: string }>(
    `external-approvals:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: sortToState(list.sort.value as never, baseColumns),
        filters: { documentNumber: list.filters.value.search },
        pageSize: list.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['documentNumber'] },
    },
);
tableState.value.sort = sortToState(list.sort.value as never, baseColumns);

function update(next: Partial<ExternalApprovalsFilters>): void {
    list.filters.value = { ...list.filters.value, ...next };
}
watch(
    () => tableState.value.filters.documentNumber,
    search => {
        if (search !== list.filters.value.search) update({ search: String(search) });
    },
);
watch(
    () => list.filters.value.search,
    search => {
        if (search !== tableState.value.filters.documentNumber)
            tableState.value.filters.documentNumber = search;
    },
);
watch(
    () => tableState.value.sort,
    s => {
        list.sort.value = sortFromState(s, baseColumns) as unknown as ExternalSort;
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

const rows = computed(() => list.items.value.map(item => ({ ...item, item })));
type Row = (typeof rows.value)[number];

const chips = computed<FilterChip[]>(() =>
    EXTERNAL_VIEWS.map(v => ({
        key: v.key,
        label: t(`externalApprovals.list.views.${v.key}`),
        variant: v.state ? EXTERNAL_STATE_VARIANT[v.state] : undefined,
        count: list.viewCounts.value?.[v.key],
        countLoading: list.viewCounts.value === null,
    })),
);

const viewsKey = 'external-approvals';
const openedWithLink = ['extsearch', 'extview', 'extfilters', 'extsortField', 'extpageSize'].some(
    k => k in useRoute().query,
);

function captureView(): TableViewState {
    return {
        filters: { ...list.filters.value },
        sort: { ...list.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort as never, baseColumns);
    tableState.value.sort = sort;
    list.sort.value = sortFromState(sort, baseColumns) as unknown as ExternalSort;
    list.filters.value = { ...state.filters };
}

const sendError = (item: ExternalApprovalItem): string =>
    [item.httpStatus ? `HTTP ${item.httpStatus}` : '', item.lastError ?? '']
        .filter(Boolean)
        .join(' · ');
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
        :search="{
            filterKey: 'documentNumber',
            placeholder: t('externalApprovals.list.searchPlaceholder'),
        }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ documentNumber: '' }"
        :empty-message="t('externalApprovals.list.empty')"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_EXTERNAL_FILTERS }"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="t('externalApprovals.list.loadFailedTitle')"
                :message="t('externalApprovals.list.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{
                list.loading.value ? '' : t('externalApprovals.list.noMatch')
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
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-documentNumber="{ data }">
            <RouterLink
                v-if="externalDocumentPath((data as Row).item)"
                :to="externalDocumentPath((data as Row).item) as string"
                >{{ formatDocumentNumber((data as Row).documentNumber ?? '') }}</RouterLink
            >
            <template v-else>{{ (data as Row).documentNumber ?? '—' }}</template>
        </template>
        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="(data as Row).createdAt as string" />
        </template>
        <template #cell-type="{ data }">{{ t(externalTypeLabelKey((data as Row).type)) }}</template>
        <template #cell-subject="{ data }">{{ (data as Row).subject ?? '—' }}</template>
        <template #cell-state="{ data }">
            <div class="external-approvals-table__state">
                <MvStatusBadge
                    :variant="EXTERNAL_STATE_VARIANT[(data as Row).state] ?? 'neutral'"
                    >{{ t(externalStateLabelKey((data as Row).state)) }}</MvStatusBadge
                >
                <span
                    v-if="(data as Row).state === 'failed'"
                    class="external-approvals-table__error"
                    >{{ sendError((data as Row).item) }}</span
                >
            </div>
        </template>
        <template #cell-link="{ data }">
            <ApprovalServiceLink :url="(data as Row).approvalUrl" />
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.external-approvals-table__state {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
}

.external-approvals-table__error {
    color: var(--el-text-color-secondary);
    font-size: 12px;
}
</style>
