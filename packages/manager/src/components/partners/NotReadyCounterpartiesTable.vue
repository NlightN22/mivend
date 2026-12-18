<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import {
    BLANK_NOT_READY_FILTERS,
    notReadyReasonKey,
    type NotReadyFilters,
} from '../../api/notReadyCounterparties';
import { withEntityOptions } from '../../api/entityFilters';
import type { NotReadyState } from '../../composables/useNotReadyCounterparties';
import type { TableViewState } from '../../composables/tableViewState';
import { formatDate } from '../../i18n/format';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildNotReadyColumns } from './notReadyColumns';

const props = defineProps<{ list: NotReadyState; administratorId: string }>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();

const baseColumns = buildNotReadyColumns();
const columns = computed(() => withEntityOptions(baseColumns));

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `not-ready-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { search: list.filters.value.search },
        pageSize: list.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);

function update(next: Partial<NotReadyFilters>): void {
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
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: String(item.counterpartyId),
        name: item.name,
        taxId: item.taxId,
        partnerId: item.partnerId,
        partner: item.partnerNumber ? `${item.partnerNumber} ${item.partnerName}` : '',
        reasons: item.reasons,
        lastOrder: item.lastOrderAt,
        orders12: item.ordersLast12Months,
    })),
);
type Row = (typeof rows.value)[number];

const filtersActive = computed(
    () => !!list.filters.value.search || list.filters.value.conditions.length > 0,
);
const emptyText = computed(() =>
    t(filtersActive.value ? 'partners.notReady.noMatch' : 'partners.notReady.empty'),
);
const openedWithLink = ['nrsearch', 'nrfilters', 'nrpageSize'].some(k => k in useRoute().query);

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/customers/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function captureView(): TableViewState {
    return {
        filters: { view: '', ...list.filters.value },
        sort: { field: '', dir: 'ASC' },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    list.filters.value = { ...BLANK_NOT_READY_FILTERS, ...state.filters };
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
        :search="{ filterKey: 'search', placeholder: t('partners.notReady.searchPlaceholder') }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_NOT_READY_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('partners.notReady.loadFailedTitle')"
                :message="t('partners.notReady.loadFailedMessage')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">{{ emptyText }}</div>
        </template>

        <template #toolbar-end>
            <TableViewsMenu
                views-key="not-ready"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-name="{ data }">
            <RouterLink :to="`/customers/${(data as Row).id}`">{{ (data as Row).name }}</RouterLink>
        </template>
        <template #cell-taxId="{ data }">{{ (data as Row).taxId || '—' }}</template>
        <template #cell-partner="{ data }">
            <RouterLink
                v-if="(data as Row).partnerId"
                :to="`/partners/${(data as Row).partnerId}`"
                >{{ (data as Row).partner }}</RouterLink
            >
            <template v-else>—</template>
        </template>
        <template #cell-reason="{ data }">
            <MvStatusBadge
                v-for="code in (data as Row).reasons"
                :key="code"
                variant="warning"
                class="not-ready-reason"
                >{{ t(notReadyReasonKey(code)) }}</MvStatusBadge
            >
        </template>
        <template #cell-lastOrder="{ data }">{{
            (data as Row).lastOrder ? formatDate((data as Row).lastOrder as string) : '—'
        }}</template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.mv-status-badge.not-ready-reason {
    white-space: normal;
    line-height: 16px;
}

a {
    color: var(--app-nav-accent);
    text-decoration: none;
}

a:hover,
a:focus-visible {
    text-decoration: underline;
}
</style>
