<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    MvStatusBadge,
    MvDocumentTypeChip,
    MvAdvancedDataTable,
    MvDateTimeCell,
    useDataTableState,
    type AdvancedDataTableColumn,
    type StatusBadgeVariant,
} from '@mivend/ui-kit';
import {
    DOCUMENT_STATUS_OPTIONS,
    DOCUMENT_STATUS_BADGE_VARIANT,
    type CustomerDocument,
} from '../../api/customers';

// Fifth consumer of @mivend/ui-kit's MvAdvancedDataTable, same shape as
// CustomerDiscountsDataTable.vue — see manager-table-standard skill. `number` (Document #) is the
// identifying/required column, backed by a real toolbar search + funnel filter
// (DocumentListOptions.search, ILIKE against the document's own number — see
// DocumentsService.findVisible's doc comment). `type` is real ERP business data with no fixed
// value set (the backend-plugin-rules skill's "Business data must live in the database" — never a
// hardcoded dropdown),
// but its checklist filter is populated from real distinct values fetched from the backend
// (`typeOptions` prop, see CustomerDocumentsTab.vue's fetchDocumentTypes) — the exact same
// `type: 'status'` filterConfig/MvColumnFilterStatus widget the Status column below already
// uses, not a bespoke filter component, and colored via resolveDocumentTypeStyle — the same
// palette function MvDocumentTypeChip (the row cell) uses, so the checklist and the row can never
// show different colors for the same type. `status` is a real status filter backed by the
// document-generation pipeline's own fixed lifecycle. `issueDate` has no filter — the backend
// doesn't support filtering by it yet (a date-range filter would need backend support first, same
// as `amount`/`order` on CustomerProformaInvoicesDataTable.vue).
const props = defineProps<{
    documents: CustomerDocument[];
    loading: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    typeOptions: string[];
    typeFilter: string[];
    statusFilter: string[];
    excludeStatusFilter: string[];
    searchFilter: string;
    administratorId: string;
}>();

const emit = defineEmits<{
    'update:filters': [
        filters: { types: string[]; statuses: string[]; excludeStatuses: string[]; search: string },
    ];
    'update:page': [page: number];
    'update:page-size': [size: number];
}>();

const { t } = useI18n();

function buildColumns(): AdvancedDataTableColumn[] {
    return [
        {
            field: 'number',
            header: t('customers.documents.columns.number'),
            width: 180,
            required: true,
            filterConfig: { type: 'text', placeholder: t('customers.documents.numberFilter') },
            mobile: { primary: true },
        },
        {
            field: 'issueDate',
            header: t('customers.documents.columns.issueDate'),
            width: 130,
            filterConfig: { type: 'none' },
        },
        {
            field: 'type',
            header: t('customers.documents.columns.type'),
            width: 140,
            // options spliced in by resolvedColumns below, once typeOptions arrives from the backend.
            filterConfig: { type: 'none' },
            filterType: 'select',
            filterOptions: [],
            filterOperators: ['in'],
        },
        {
            field: 'status',
            header: t('customers.documents.columns.status'),
            width: 140,
            filterConfig: { type: 'none' },
            filterType: 'select',
            filterOptions: DOCUMENT_STATUS_OPTIONS.filter(o => o.value).map(o => ({
                value: o.value,
                label: t(`customers.documents.status.${o.value}`),
            })),
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
    ];
}
const ALL_COLUMNS = buildColumns();

// Splices in the Type column's live options — see ALL_COLUMNS' doc comment on the 'type' entry —
// same shape as CustomerOrdersDataTable.vue's resolvedColumns (its 'placedBy' entry).
const resolvedColumns = computed<AdvancedDataTableColumn[]>(() =>
    buildColumns().map(col =>
        col.field === 'type'
            ? { ...col, filterOptions: props.typeOptions.map(value => ({ value, label: value })) }
            : col,
    ),
);

const conditions = computed<FilterCondition[]>(() => [
    ...(props.typeFilter.length
        ? [{ columnKey: 'type', operator: 'in' as const, value: props.typeFilter }]
        : []),
    ...(props.statusFilter.length
        ? [{ columnKey: 'status', operator: 'in' as const, value: props.statusFilter }]
        : []),
    ...(props.excludeStatusFilter.length
        ? [{ columnKey: 'status', operator: 'notIn' as const, value: props.excludeStatusFilter }]
        : []),
]);

// Several conditions of one kind on a column narrow each other (type, status in) or add up (status notIn).
function listsOf(next: FilterCondition[], key: string, operator: string): string[][] {
    return next
        .filter(c => c.columnKey === key && c.operator === operator && Array.isArray(c.value))
        .map(c => c.value as string[]);
}
const intersect = (lists: string[][]): string[] =>
    lists.length ? lists.reduce((all, list) => all.filter(v => list.includes(v))) : [];
function onConditions(next: FilterCondition[]): void {
    emit('update:filters', {
        types: intersect(listsOf(next, 'type', 'in')),
        statuses: intersect(listsOf(next, 'status', 'in')),
        excludeStatuses: [...new Set(listsOf(next, 'status', 'notIn').flat())],
        search: tableState.value.filters.number,
    });
}

interface DocumentFilterState {
    [key: string]: unknown;
    number: string;
}
const BLANK_FILTERS: DocumentFilterState = { number: '' };

const { state: tableState } = useDataTableState<DocumentFilterState>(
    `customer-documents-datatable:${props.administratorId || 'anonymous'}`,
    {
        columnOrder: ALL_COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(ALL_COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { number: props.searchFilter },
        pageSize: props.pageSize,
    },
    {
        columns: ALL_COLUMNS,
        allowedFilterKeys: ['number'],
        // type/status/number(search)/pageSize are the tab's own concern (it owns the fetch) —
        // always seed from the tab's current prop values, never from stale localStorage.
        externallyOwned: { pageSize: true, filterKeys: ['number'] },
    },
);

watch(
    () => tableState.value.filters,
    f =>
        emit('update:filters', {
            types: props.typeFilter,
            statuses: props.statusFilter,
            excludeStatuses: props.excludeStatusFilter,
            search: f.number,
        }),
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);

watch(
    () => props.searchFilter,
    v => {
        tableState.value.filters = { ...tableState.value.filters, number: v };
    },
);
watch(
    () => props.pageSize,
    v => {
        tableState.value.pageSize = v;
    },
);

interface DocumentRow {
    [key: string]: unknown;
    id: string;
    number: string;
    type: string;
    issueDate: string;
    status: string;
    statusVariant: StatusBadgeVariant;
}
const rows = computed<DocumentRow[]>(() =>
    props.documents.map(doc => ({
        id: doc.id,
        number: doc.number,
        type: doc.type,
        issueDate: doc.issueDate,
        status: DOCUMENT_STATUS_OPTIONS.some(o => o.value === doc.status)
            ? t(`customers.documents.status.${doc.status}`)
            : doc.status,
        statusVariant: DOCUMENT_STATUS_BADGE_VARIANT[doc.status] ?? 'neutral',
    })),
);
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="resolvedColumns"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="49"
        :header-height-px="65"
        :conditions="conditions"
        :default-filters="BLANK_FILTERS"
        :search="{ filterKey: 'number', placeholder: t('customers.documents.search') }"
        :empty-message="t('customers.documents.empty')"
        @update:conditions="onConditions"
        @update:page="p => emit('update:page', p)"
        @reset-page="emit('update:page', 1)"
    >
        <template #cell-issueDate="{ data }">
            <MvDateTimeCell :value="(data as DocumentRow).issueDate" />
        </template>
        <template #cell-type="{ data }">
            <MvDocumentTypeChip :type="(data as DocumentRow).type" />
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as DocumentRow).statusVariant">{{
                (data as DocumentRow).status
            }}</MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>
