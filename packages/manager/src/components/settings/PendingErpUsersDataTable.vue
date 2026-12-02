<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvSelect,
    MvStatusBadge,
    MvAdvancedDataTable,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { AssignableRole, PendingErpUserRow } from '../../api/users';
import { useRoleLabels } from '../../composables/useRoleLabels';
import { isSuggested, suggestionReason } from '../../utils/positionRoleSuggestion';
import { entityFilter } from '../../api/entityFilters';

// ERP candidates with no manager-portal account yet; no status filter, the whole dataset is pending.
const { t } = useI18n();
const { roleName } = useRoleLabels();
const props = defineProps<{
    users: PendingErpUserRow[];
    loading: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    searchFilter: string;
    creatingErpId: string | null;
    departmentName: (departmentId: string | null) => string;
    positionOptions: { value: string; label: string }[];
    departmentOptions: { value: string; label: string }[];
    conditions: FilterCondition[];
    roles: AssignableRole[];
}>();

const emit = defineEmits<{
    'update:search': [search: string];
    'update:conditions': [conditions: FilterCondition[]];
    'update:page': [page: number];
    'update:page-size': [size: number];
    create: [erpId: string, roleId: string];
}>();

const ALL_COLUMNS = computed<AdvancedDataTableColumn[]>(() => [
    {
        field: 'fullName',
        header: t('settingsAccess.users.columns.name'),
        width: 200,
        required: true,
        filterConfig: { type: 'text', placeholder: t('settingsAccess.pending.filters.name') },
        mobile: { primary: true },
    },
    {
        field: 'email',
        header: t('settingsAccess.users.columns.email'),
        width: 220,
        filterConfig: { type: 'none' },
    },
    {
        field: 'department',
        header: t('settingsAccess.users.columns.department'),
        width: 160,
        filterConfig: { type: 'none' },
        ...entityFilter('department', { options: [], serverField: 'departmentId' }),
    },
    {
        field: 'position',
        header: t('settingsAccess.pending.columns.position'),
        width: 180,
        filterConfig: { type: 'none' },
        filterType: 'select',
        filterField: 'positionErpId',
        filterOptions: [],
    },
    {
        field: 'role',
        header: t('positionRoles.createRole'),
        width: 260,
        filterConfig: { type: 'none' },
    },
    {
        field: 'status',
        header: t('settingsAccess.users.columns.status'),
        width: 110,
        filterConfig: { type: 'none' },
        mobile: { badge: true },
    },
    {
        field: 'action',
        header: t('settingsAccess.pending.columns.action'),
        width: 170,
        filterConfig: { type: 'none' },
    },
]);

interface PendingFilterState {
    [key: string]: unknown;
    fullName: string;
}
const BLANK_FILTERS: PendingFilterState = { fullName: '' };

const columns = computed<AdvancedDataTableColumn[]>(() =>
    ALL_COLUMNS.value.map(col =>
        col.field === 'position'
            ? { ...col, filterOptions: props.positionOptions }
            : col.field === 'department'
              ? { ...col, filterOptions: props.departmentOptions }
              : col,
    ),
);

const { state: tableState } = useDataTableState<PendingFilterState>(
    'settings-pending-erp-users-datatable',
    {
        columnOrder: ALL_COLUMNS.value.map(c => c.field),
        columnWidths: Object.fromEntries(ALL_COLUMNS.value.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { fullName: props.searchFilter },
        pageSize: props.pageSize,
    },
    {
        columns: ALL_COLUMNS.value,
        allowedFilterKeys: ['fullName'],
        externallyOwned: { pageSize: true, filterKeys: ['fullName'] },
    },
);

watch(
    () => tableState.value.filters,
    f => {
        emit('update:search', f.fullName);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);
watch(
    () => props.searchFilter,
    v => {
        tableState.value.filters = { ...tableState.value.filters, fullName: v };
    },
);
watch(
    () => props.pageSize,
    v => {
        tableState.value.pageSize = v;
    },
);

interface Row {
    [key: string]: unknown;
    id: string;
    erpId: string;
    fullName: string;
    email: string;
    department: string;
    position: string;
    user: PendingErpUserRow;
}
const rows = computed<Row[]>(() =>
    props.users.map(u => ({
        id: u.id,
        erpId: u.erpId,
        fullName: u.fullName ?? u.email ?? u.erpId,
        email: u.email ?? '—',
        department: props.departmentName(u.departmentId),
        position: u.position ?? '—',
        user: u,
    })),
);

// A suggestion only pre-selects the role; the administrator is created with it after the human presses create.
const chosen = reactive<Record<string, string>>({});
const roleOptions = computed(() => [
    { value: '', label: t('positionRoles.noRole') },
    ...props.roles.map(r => ({ value: r.id, label: roleName(r.code) })),
]);
const roleIdOf = (code: string): string => props.roles.find(r => r.code === code)?.id ?? '';
function chosenRoleId(row: Row): string {
    if (row.erpId in chosen) return chosen[row.erpId];
    const suggestion = row.user.roleSuggestion;
    return isSuggested(suggestion) ? roleIdOf(suggestion.roleCode) : '';
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="68"
        :header-height-px="65"
        :conditions="conditions"
        :default-filters="BLANK_FILTERS"
        :search="{ filterKey: 'fullName', placeholder: t('settingsAccess.pending.search') }"
        :empty-message="t('settingsAccess.pending.empty')"
        @update:conditions="emit('update:conditions', $event)"
        @update:page="p => emit('update:page', p)"
        @reset-page="emit('update:page', 1)"
    >
        <template #toolbar-start>
            <slot name="view-chips" />
        </template>

        <template #cell-role="{ data }">
            <MvSelect
                :model-value="chosenRoleId(data as Row)"
                :options="roleOptions"
                :disabled="creatingErpId !== null"
                @update:model-value="chosen[(data as Row).erpId] = $event"
            />
            <div
                v-if="suggestionReason((data as Row).user.roleSuggestion)"
                class="pending-role__reason"
                :title="suggestionReason((data as Row).user.roleSuggestion)"
            >
                {{ suggestionReason((data as Row).user.roleSuggestion) }}
            </div>
        </template>
        <template #cell-status>
            <MvStatusBadge variant="warning">{{
                t('settingsAccess.pending.status')
            }}</MvStatusBadge>
        </template>
        <template #cell-action="{ data }">
            <MvButton
                size="sm"
                :loading="creatingErpId === (data as Row).erpId"
                :disabled="creatingErpId !== null && creatingErpId !== (data as Row).erpId"
                @click="emit('create', (data as Row).erpId, chosenRoleId(data as Row))"
            >
                {{ t('settingsAccess.pending.create') }}
            </MvButton>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.pending-role__reason {
    margin-top: 2px;
    font-size: 12px;
    color: var(--app-text-body2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
</style>
