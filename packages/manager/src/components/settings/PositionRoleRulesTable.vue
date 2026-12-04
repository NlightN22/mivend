<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    MvEntityActionButton,
} from '@mivend/ui-kit';
import type { PositionRoleRuleRow } from '../../api/positionRoleRules';
import { useRoleLabels } from '../../composables/useRoleLabels';
import { tr } from '../../utils/lazyLabels';

// Few rows edited as a whole, so search is client-side (same exemption class as DepartmentBranchTable.vue).
const props = defineProps<{ rules: PositionRoleRuleRow[]; loading: boolean }>();
const emit = defineEmits<{ add: []; edit: [rule: PositionRoleRuleRow]; remove: [id: string] }>();
const { t } = useI18n();
const { roleName } = useRoleLabels();

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`positionRoles.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'rule',
        get header() {
            return col('rule');
        },
        width: 270,
        minWidth: 200,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'role',
        get header() {
            return col('role');
        },
        width: 150,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'priority',
        get header() {
            return col('priority');
        },
        width: 115,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'matches',
        get header() {
            return col('matches');
        },
        width: 115,
        filterConfig: NOT_FILTERED,
    },
    { field: 'actions', header: '', width: 210, align: 'end', filterConfig: NOT_FILTERED },
];

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'settings-position-roles-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { search: '' },
        pageSize: 50,
    },
    { columns: COLUMNS, allowedFilterKeys: ['search'], externallyOwned: { pageSize: true } },
);

interface Row {
    [key: string]: unknown;
    id: string;
    rule: string;
    kind: string;
    role: string;
    priority: string;
    matches: number;
    holders: number;
    source: PositionRoleRuleRow;
}
const rows = computed<Row[]>(() => {
    const term = String(tableState.value.filters.search ?? '')
        .trim()
        .toLowerCase();
    return props.rules
        .map(r => ({
            id: r.id,
            rule:
                r.kind === 'position'
                    ? (r.positionName ?? r.positionErpId ?? '')
                    : (r.keyword ?? ''),
            kind: r.kind,
            role: roleName(r.roleCode),
            priority: r.kind === 'keyword' ? String(r.priority) : '—',
            matches: r.matchCount,
            holders: r.holderCount,
            source: r,
        }))
        .filter(r => !term || r.rule.toLowerCase().includes(term));
});
const page = ref(1);
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="loading"
        :total-items="rows.length"
        :page="page"
        data-key="id"
        :row-height-px="56"
        :header-height-px="56"
        :default-filters="{ search: '' }"
        :search="{ filterKey: 'search', placeholder: t('positionRoles.search') }"
        :empty-message="t('positionRoles.empty')"
        @update:page="p => (page = p)"
        @reset-page="page = 1"
    >
        <template #toolbar-end>
            <MvButton @click="emit('add')">{{ t('positionRoles.add') }}</MvButton>
        </template>
        <template #cell-rule="{ data }">
            <div class="position-rules__rule">
                <MvStatusBadge :variant="(data as Row).kind === 'position' ? 'info' : 'neutral'">{{
                    t(`positionRoles.kind.${(data as Row).kind}`)
                }}</MvStatusBadge>
                <span>{{ (data as Row).rule }}</span>
                <span v-if="(data as Row).kind === 'position'" class="position-rules__meta">{{
                    t('positionRoles.columns.holders', { count: (data as Row).holders })
                }}</span>
            </div>
        </template>
        <template #cell-actions="{ data }">
            <div class="position-rules__actions">
                <MvButton
                    variant="secondary"
                    size="sm"
                    @click="emit('edit', (data as Row).source)"
                    >{{ t('positionRoles.edit') }}</MvButton
                >
                <MvEntityActionButton
                    size="sm"
                    @click="emit('remove', (data as Row).id)"
                    action="delete"
                    :label="t('positionRoles.delete')"
                />
            </div>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.position-rules__rule {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
}
.position-rules__meta {
    font-size: 12px;
    color: var(--app-text-body2);
}
.position-rules__actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
}
</style>
