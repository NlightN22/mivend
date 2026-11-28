<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    type AdvancedDataTableRowClickPayload,
    type StatusBadgeVariant,
} from '@mivend/ui-kit';
import {
    conditionsFromQuery,
    conditionsToQuery,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { useAuthStore } from '../../stores/auth';
import {
    TEAM_FILTER_COLUMNS,
    TEAM_STATUS_BADGE_VARIANT,
    type BranchOption,
    type DepartmentOption,
    type TeamDirectoryMember,
    type TeamFilters,
    type TeamMemberStatus,
} from '../../api/team';

const { t } = useI18n();
const router = useRouter();
const canOpenCards = useAuthStore().hasPermission('ReadManagerCard');

// Server-side paginated + filtered (manager-table-standard). No sortField: the directory has one
// stable order and a name sort would leak the order of masked names. Position has no
// server filter, hence no filter UI.
const props = defineProps<{
    members: TeamDirectoryMember[];
    departments: DepartmentOption[];
    branches: BranchOption[];
    roleOptions: { value: string; label: string }[];
    loading: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    filters: TeamFilters;
    administratorId: string;
    canManageUsers: boolean;
}>();

const emit = defineEmits<{
    'update:filters': [filters: TeamFilters];
    'update:page': [page: number];
    'update:page-size': [size: number];
    'manage-users': [];
}>();

const ALL_COLUMNS = computed<AdvancedDataTableColumn[]>(() => [
    {
        field: 'name',
        header: t('team.columns.name'),
        width: 200,
        required: true,
        filterConfig: { type: 'text', placeholder: t('team.filters.name') },
        mobile: { primary: true },
    },
    {
        field: 'department',
        header: t('team.columns.department'),
        width: 200,
        filterConfig: { type: 'none' },
        filterType: 'select',
        filterOptions: props.departments.map(d => ({ value: d.erpId, label: d.name })),
        filterOperators: ['in', 'notIn'],
        filterNullable: true,
    },
    {
        field: 'position',
        header: t('team.columns.position'),
        width: 180,
        filterConfig: { type: 'none' },
    },
    {
        field: 'branch',
        header: t('team.columns.branch'),
        width: 160,
        filterConfig: { type: 'none' },
        filterType: 'select',
        filterOptions: props.branches.map(b => ({ value: b.id, label: b.name })),
        filterOperators: ['in', 'notIn'],
        filterNullable: true,
    },
    {
        field: 'roles',
        header: t('team.columns.roles'),
        width: 200,
        filterConfig: { type: 'none' },
        filterType: 'select',
        filterOptions: props.roleOptions,
        filterOperators: ['in', 'notIn'],
        filterNullable: true,
    },
    {
        field: 'erpId',
        header: t('team.columns.erpId'),
        width: 140,
        filterConfig: { type: 'none' },
    },
    {
        field: 'status',
        header: t('team.columns.status'),
        width: 130,
        filterConfig: { type: 'none' },
        mobile: { badge: true },
    },
]);

interface TeamFilterState {
    [key: string]: unknown;
    name: string;
}
const BLANK_FILTERS: TeamFilterState = { name: '' };
const FILTER_KEYS = ['name'];

const conditions = computed<FilterCondition[]>(() =>
    conditionsFromQuery(props.filters.conditions, TEAM_FILTER_COLUMNS),
);
function onConditions(next: FilterCondition[]): void {
    emit('update:filters', { ...props.filters, conditions: conditionsToQuery(next) });
}

const { state: tableState } = useDataTableState<TeamFilterState>(
    `team-directory-datatable:${props.administratorId || 'anonymous'}`,
    {
        columnOrder: ALL_COLUMNS.value.map(c => c.field),
        columnWidths: Object.fromEntries(ALL_COLUMNS.value.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { name: props.filters.search },
        pageSize: props.pageSize,
    },
    {
        columns: ALL_COLUMNS.value,
        allowedFilterKeys: FILTER_KEYS,
        externallyOwned: { pageSize: true, filterKeys: FILTER_KEYS },
    },
);

watch(
    () => tableState.value.filters,
    f => {
        if (f.name !== props.filters.search) {
            emit('update:filters', { ...props.filters, search: f.name });
        }
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);
watch(
    () => props.filters,
    f => {
        tableState.value.filters = { name: f.search };
    },
    { deep: true },
);
watch(
    () => props.pageSize,
    v => {
        tableState.value.pageSize = v;
    },
);

function onRowClick(event: AdvancedDataTableRowClickPayload<TeamRow>): void {
    if (!canOpenCards) return;
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/team/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function branchName(branchId: string | null): string {
    if (!branchId) return '—';
    return props.branches.find(b => b.id === branchId)?.name ?? '—';
}

function memberStatus(m: TeamDirectoryMember): TeamMemberStatus {
    if (!m.active) return 'inactive';
    return m.departmentId ? 'active' : 'unassigned';
}

interface TeamRow {
    [key: string]: unknown;
    id: string;
    name: string;
    department: string;
    position: string;
    branch: string;
    roles: string[];
    erpId: string;
    status: TeamMemberStatus;
    statusVariant: StatusBadgeVariant;
}
const rows = computed<TeamRow[]>(() =>
    props.members.map(m => {
        const status = memberStatus(m);
        return {
            id: m.id,
            name: m.firstName && m.lastName ? `${m.firstName} ${m.lastName}` : '—',
            department: m.departmentName ?? m.departmentId ?? '—',
            position: m.position ?? '—',
            branch: branchName(m.branchId),
            roles: m.roleCodes,
            erpId: m.erpId ?? '—',
            status,
            statusVariant: TEAM_STATUS_BADGE_VARIANT[status],
        };
    }),
);
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="ALL_COLUMNS"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="49"
        :header-height-px="65"
        :conditions="conditions"
        :default-filters="BLANK_FILTERS"
        :search="{ filterKey: 'name', placeholder: t('team.table.searchPlaceholder') }"
        :empty-message="t('team.table.empty')"
        @update:conditions="onConditions"
        @update:page="p => emit('update:page', p)"
        @reset-page="emit('update:page', 1)"
        @row-click="onRowClick"
    >
        <template #toolbar-start>
            <slot name="view-chips" />
        </template>
        <template #toolbar-end>
            <MvButton
                v-if="canManageUsers"
                variant="secondary"
                size="sm"
                @click="emit('manage-users')"
            >
                {{ t('team.table.manageRoles') }}
            </MvButton>
        </template>

        <template #cell-roles="{ data }">
            <span v-if="!(data as TeamRow).roles.length">—</span>
            <span v-else class="team-directory-table__roles">
                <MvStatusBadge v-for="code in (data as TeamRow).roles" :key="code" variant="info">
                    {{ code }}
                </MvStatusBadge>
            </span>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as TeamRow).statusVariant">
                {{ t(`team.status.${(data as TeamRow).status}`) }}
            </MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.team-directory-table__roles {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
</style>
