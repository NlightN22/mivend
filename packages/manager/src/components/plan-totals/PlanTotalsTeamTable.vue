<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import {
    CHILDREN_PAGE,
    type CustomerTotalsPageState,
} from '../../composables/useCustomerTotalsPage';
import { useCurrency } from '../../composables/useCurrency';
import { buildTeamTotalColumns } from './planTotalColumns';
import PlanTotalMarks from './PlanTotalMarks.vue';

const props = defineProps<{ state: CustomerTotalsPageState; administratorId: string }>();
const s = props.state;
const { t, n } = useI18n();
const { formatMinorExact } = useCurrency();
const columns = buildTeamTotalColumns();
const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    `plan-totals-team-v1:${props.administratorId}`,
    {
        columnOrder: columns.map(c => c.field),
        columnWidths: Object.fromEntries(columns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: {},
        pageSize: CHILDREN_PAGE,
    },
    { columns, allowedFilterKeys: [], externallyOwned: { pageSize: true } },
);

const money = (value: number | null): string => (value === null ? '—' : formatMinorExact(value));
const rows = computed(() =>
    (s.level.value?.children ?? []).map(child => ({
        id: child.personErpId ?? '',
        person: child.name ?? t('planTotals.unnamed', { id: child.personErpId }),
        customers: n(child.totals.customers),
        total: money(child.totals.total),
        primaryAmount: money(child.totals.primaryAmount),
        productAmount: money(child.totals.productAmount),
        totals: child.totals,
    })),
);
type Row = (typeof rows.value)[number];
const open = (event: AdvancedDataTableRowClickPayload<Row>): void => {
    s.person.value = event.row.id;
};
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="s.levelLoading.value"
        :total-items="s.level.value?.childCount ?? 0"
        :page="s.childPage.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :default-filters="{}"
        :empty-message="t('planTotals.noTeam')"
        @update:page="s.childPage.value = $event"
        @row-click="open"
    >
        <template #cell-person="{ data }">
            <button
                type="button"
                class="mv-cell-link plan-totals-team__person"
                @click.stop="s.person.value = (data as Row).id"
            >
                {{ (data as Row).person }}
            </button>
        </template>
        <template #cell-marks="{ data }">
            <PlanTotalMarks :flags="(data as Row).totals" />
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.plan-totals-team__person {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    cursor: pointer;
    text-align: left;
}
</style>
