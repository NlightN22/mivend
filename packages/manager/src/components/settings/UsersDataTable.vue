<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import {
    entityColumn,
    entityFilter,
    withEntityColumnOptions,
    withEntityOptions,
} from '../../api/entityFilters';
import { useRoleLabels } from '../../composables/useRoleLabels';
import {
    MvButton,
    MvModal,
    MvSelect,
    MvStatusBadge,
    MvSwitch,
    MvAdvancedDataTable,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import type { PortalUser } from '../../api/users';
import type { RoleSummary } from '../../api/settings';
import { roleMismatchText, suggestionReason } from '../../utils/positionRoleSuggestion';

// Email is the identifying/searched column: unique per administrator, unlike the name.
const { t } = useI18n();
const { roleName } = useRoleLabels();
const props = defineProps<{
    users: PortalUser[];
    loading: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    conditions: FilterCondition[];
    searchFilter: string;
    roles: RoleSummary[];
    savingRoleId: string | null;
    resendingId: string | null;
    departmentName: (departmentId: string | null) => string;
}>();

const emit = defineEmits<{
    'update:filters': [filters: { conditions: FilterCondition[]; search: string }];
    'update:page': [page: number];
    'update:page-size': [size: number];
    'toggle-active': [user: PortalUser, isActive: boolean];
    'change-role': [user: PortalUser, roleId: string];
    'resend-password-reset': [user: PortalUser];
}>();

const ALL_COLUMNS = computed<AdvancedDataTableColumn[]>(() =>
    withEntityOptions([
        {
            field: 'name',
            header: t('settingsAccess.users.columns.name'),
            width: 200,
            priority: 10,
            minWidth: 140,
            filterConfig: { type: 'none' },
            mobile: { primary: true },
        },
        {
            field: 'emailAddress',
            header: t('settingsAccess.users.columns.email'),
            width: 220,
            priority: 10,
            minWidth: 180,
            required: true,
            filterConfig: { type: 'text', placeholder: t('settingsAccess.users.filters.email') },
        },
        {
            field: 'department',
            header: t('settingsAccess.users.columns.department'),
            width: 160,
            priority: 5,
            minWidth: 110,
            filterConfig: { type: 'none' },
            ...entityFilter('department', { serverField: 'departmentId' }),
        },
        {
            field: 'role',
            header: t('settingsAccess.users.columns.role'),
            width: 190,
            priority: 9,
            minWidth: 150,
            filterConfig: { type: 'none' },
        },
        {
            field: 'status',
            header: t('settingsAccess.users.columns.status'),
            width: 130,
            priority: 9,
            minWidth: 120,
            filterConfig: { type: 'none' },
            filterType: 'select',
            filterOptions: [
                { value: 'active', label: t('settingsAccess.users.status.active') },
                { value: 'inactive', label: t('settingsAccess.users.status.inactive') },
            ],
            filterOperators: ['in', 'notIn'],
            mobile: { badge: true },
        },
        {
            field: 'active',
            header: t('settingsAccess.users.columns.active'),
            width: 90,
            priority: 6,
            minWidth: 90,
            filterConfig: { type: 'none' },
        },
        {
            field: 'actions',
            header: '',
            width: 170,
            priority: 10,
            minWidth: 150,
            required: true,
            filterConfig: { type: 'none' },
        },
    ]),
);

interface UserFilterState {
    [key: string]: unknown;
    emailAddress: string;
}
const BLANK_FILTERS: UserFilterState = { emailAddress: '' };

// The branch has no column of its own: the rows do not show it.
const extraFilterColumns = computed(() =>
    withEntityColumnOptions([entityColumn('branch', { serverField: 'branchId' })]),
);

function onConditions(next: FilterCondition[]): void {
    emit('update:filters', { conditions: next, search: tableState.value.filters.emailAddress });
}

const { state: tableState } = useDataTableState<UserFilterState>(
    'settings-users-datatable',
    {
        columnOrder: ALL_COLUMNS.value.map(c => c.field),
        columnWidths: Object.fromEntries(ALL_COLUMNS.value.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { emailAddress: props.searchFilter },
        pageSize: props.pageSize,
    },
    {
        columns: ALL_COLUMNS.value,
        allowedFilterKeys: ['emailAddress'],
        // status/search/pageSize are owned by UsersPage.vue, which runs the real fetch.
        externallyOwned: { pageSize: true, filterKeys: ['emailAddress'] },
    },
);

watch(
    () => tableState.value.filters,
    f => emit('update:filters', { conditions: props.conditions, search: f.emailAddress }),
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);
watch(
    () => props.searchFilter,
    v => {
        tableState.value.filters = { ...tableState.value.filters, emailAddress: v };
    },
);
watch(
    () => props.pageSize,
    v => {
        tableState.value.pageSize = v;
    },
);

interface UserRow {
    [key: string]: unknown;
    id: string;
    name: string;
    emailAddress: string;
    department: string;
    role: string;
    roleId: string;
    status: string;
    isActive: boolean;
    user: PortalUser;
}
const rows = computed<UserRow[]>(() =>
    props.users.map(u => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        emailAddress: u.emailAddress,
        department: props.departmentName(u.departmentId),
        role:
            props.roles.find(r => r.code === u.roleCodes[0])?.code ??
            t('settingsAccess.users.noRole'),
        roleId: props.roles.find(r => r.code === u.roleCodes[0])?.id ?? '',
        status: u.isActive ? 'active' : 'inactive',
        isActive: u.isActive,
        user: u,
    })),
);

const mismatch = (user: PortalUser): string =>
    roleMismatchText(
        user.roleCodes,
        user.roleSuggestion,
        roleName,
        props.roles.map(r => r.code),
    );

// Only deactivation asks for confirmation, so the modal opens from the OFF direction only.
const confirmTarget = ref<UserRow | null>(null);
function onToggle(row: UserRow, next: boolean): void {
    if (!next) {
        confirmTarget.value = row;
        return;
    }
    emit('toggle-active', row.user, true);
}
function confirmDeactivate(): void {
    if (confirmTarget.value) emit('toggle-active', confirmTarget.value.user, false);
    confirmTarget.value = null;
}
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
        :row-height-px="68"
        :header-height-px="65"
        :conditions="props.conditions"
        :extra-filter-columns="extraFilterColumns"
        :default-filters="BLANK_FILTERS"
        :search="{ filterKey: 'emailAddress', placeholder: t('settingsAccess.users.search') }"
        :empty-message="t('settingsAccess.users.empty')"
        @update:conditions="onConditions"
        @update:page="p => emit('update:page', p)"
        @reset-page="emit('update:page', 1)"
    >
        <template #toolbar-start>
            <slot name="view-chips" />
        </template>

        <template #cell-role="{ data }">
            <MvSelect
                :model-value="(data as UserRow).roleId"
                :options="roles.map(r => ({ value: r.id, label: roleName(r.code) }))"
                :disabled="savingRoleId === (data as UserRow).id"
                @update:model-value="emit('change-role', (data as UserRow).user, $event)"
            />
            <MvStatusBadge
                v-if="mismatch((data as UserRow).user)"
                variant="warning"
                clamp
                class="users-table__mismatch"
                :title="suggestionReason((data as UserRow).user.roleSuggestion)"
                >{{ mismatch((data as UserRow).user) }}</MvStatusBadge
            >
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as UserRow).isActive ? 'success' : 'neutral'">
                {{
                    (data as UserRow).isActive
                        ? t('settingsAccess.users.status.active')
                        : t('settingsAccess.users.status.inactive')
                }}
            </MvStatusBadge>
        </template>
        <template #cell-active="{ data }">
            <MvSwitch
                :model-value="(data as UserRow).isActive"
                @update:model-value="onToggle(data as UserRow, $event)"
            />
        </template>
        <template #cell-actions="{ data }">
            <div class="users-table__actions">
                <MvButton
                    variant="secondary"
                    size="sm"
                    :loading="resendingId === (data as UserRow).id"
                    @click="emit('resend-password-reset', (data as UserRow).user)"
                >
                    {{ t('settingsAccess.users.resendLink') }}
                </MvButton>
            </div>
        </template>
    </MvAdvancedDataTable>

    <MvModal
        v-if="confirmTarget"
        :title="t('settingsAccess.users.deactivateTitle')"
        @close="confirmTarget = null"
    >
        <p class="users-table__confirm-text">
            {{ t('settingsAccess.users.deactivateText', { name: confirmTarget.name }) }}
        </p>
        <div class="users-table__confirm-actions">
            <MvButton variant="secondary" @click="confirmTarget = null">{{
                t('common.cancel')
            }}</MvButton>
            <MvButton variant="danger" @click="confirmDeactivate">{{
                t('settingsAccess.users.deactivate')
            }}</MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.users-table__confirm-text {
    margin: 0 0 18px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    line-height: 1.5;
}

.users-table__mismatch {
    margin-top: 4px;
}

.users-table__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.users-table__confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
