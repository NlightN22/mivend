<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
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
    BLANK_CREDIT_TERM_FILTERS,
    CREDIT_TERM_STATUS_VARIANT,
    CREDIT_TERM_VIEWS,
    restoreCreditTermFilters,
    type CreditTermListFilters,
    type CreditTermSort,
} from '../../api/creditTermList';
import { CREDIT_TERM_URL_DEFAULTS } from '../../composables/creditTermListUrl';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { useCounterpartyPartners } from '../../composables/useCounterpartyPartners';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import { CREDIT_TERM_COLUMNS as COLUMNS } from './creditTermColumns';
import { sortFromState, sortToState } from './creditTermSort';
import type { CreditTermTableRow } from './creditTermRows';

const { t } = useI18n();

const props = defineProps<{
    rows: CreditTermTableRow[];
    loading: boolean;
    failed: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    filters: CreditTermListFilters;
    sort: CreditTermSort;
    viewCounts: Record<string, number> | null;
    administratorId: string;
}>();

const partners = useCounterpartyPartners(() => props.rows.map(r => r.counterpartyErpId), 'erpIds');

const emit = defineEmits<{
    'update:filters': [filters: CreditTermListFilters];
    'update:sort': [sort: CreditTermSort];
    'update:page': [page: number];
    'update:page-size': [size: number];
    'clear-filters': [];
    retry: [];
}>();

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `credit-term-v1:${props.administratorId}`,
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: ['justification'],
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

const chips = computed<FilterChip[]>(() =>
    CREDIT_TERM_VIEWS.map(v => ({
        key: v.key,
        label: t(`creditTerm.views.${v.key}`),
        variant: v.status ? CREDIT_TERM_STATUS_VARIANT[v.status] : undefined,
        count: props.viewCounts?.[v.key],
        countLoading: props.viewCounts === null,
    })),
);

const openedWithLink = Object.keys(CREDIT_TERM_URL_DEFAULTS).some(k => k in useRoute().query);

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
        { field: state.sort.field as CreditTermSort['field'], dir: state.sort.dir },
        COLUMNS,
    );
    tableState.value.sort = sort;
    emit('update:sort', sortFromState(sort, COLUMNS));
    emit('update:filters', restoreCreditTermFilters(state.filters));
}

const row = (data: unknown): CreditTermTableRow => data as CreditTermTableRow;
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="64"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('creditTerm.list.searchPlaceholder') }"
        :conditions="filters.conditions"
        :default-filters="{ search: BLANK_CREDIT_TERM_FILTERS.search }"
        :empty-message="t('creditTerm.list.empty')"
        @update:conditions="emit('update:filters', { ...filters, conditions: $event })"
        @update:page="emit('update:page', $event)"
        @reset-page="emit('update:page', 1)"
        @clear-filters="emit('clear-filters')"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="failed"
                :title="t('creditTerm.list.loadFailedTitle')"
                :message="t('creditTerm.list.loadFailedMessage')"
                @retry="emit('retry')"
            />
            <template v-else>{{ loading ? '' : t('creditTerm.list.empty') }}</template>
        </template>

        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="filters.view"
                @select="emit('update:filters', { ...filters, view: $event })"
            />
        </template>

        <template #toolbar-end>
            <TableViewsMenu
                views-key="credit-term-requests"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-number="{ data }">
            <span class="mv-cell-id">{{ formatDocumentNumber(row(data).number) }}</span>
        </template>

        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="row(data).createdAt" />
        </template>

        <template #cell-customer="{ data }">
            <span class="mv-cell-primary" :title="row(data).customer">
                <PartnerNameLink
                    :name="row(data).customer"
                    :partner="partners.get(row(data).counterpartyErpId)"
                />
            </span>
        </template>

        <template #cell-extraDays="{ data }">
            {{ t('creditTerm.days', { n: row(data).extraDays }) }}
        </template>

        <template #cell-status="{ data }">
            <MvStatusBadge
                :variant="CREDIT_TERM_STATUS_VARIANT[row(data).status] ?? 'neutral'"
                :title="row(data).statusReason"
                >{{ t(`creditTerm.status.${row(data).status}`) }}</MvStatusBadge
            >
        </template>

        <template #cell-decidedAt="{ data }">
            <MvDateTimeCell v-if="row(data).decidedAt" :value="row(data).decidedAt" />
            <template v-else>—</template>
        </template>

        <template #cell-justification="{ data }">
            <span class="mv-cell-meta" :title="row(data).justification">{{
                row(data).justification
            }}</span>
        </template>
    </MvAdvancedDataTable>
</template>
