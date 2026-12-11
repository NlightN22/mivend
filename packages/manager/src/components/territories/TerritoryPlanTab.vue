<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import { SALES_PLAN_STATUS_VARIANT, type SalesPlanStatus } from '../../api/salesPlans';
import { useTerritoryPlans } from '../../composables/useTerritoryPlans';
import { useSalesPlanCapabilities } from '../../composables/useSalesPlanCapabilities';
import { formatPeriod } from '../sales-plans/salesPlansRows';
import { buildPlanColumns } from './territoryPlanColumns';

const props = defineProps<{ territoryId: string }>();
const { t } = useI18n();
const router = useRouter();
const state = useTerritoryPlans(computed(() => props.territoryId));
const { canCreate } = useSalesPlanCapabilities();
const columns = buildPlanColumns();
const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    'territory-plans-v1',
    {
        columnOrder: columns.map(c => c.field),
        columnWidths: Object.fromEntries(columns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: {},
        pageSize: state.pageSize.value,
    },
    { columns, allowedFilterKeys: [], externallyOwned: { pageSize: true, filterKeys: [] } },
);

const rows = computed(() =>
    state.items.value.map(plan => ({
        id: plan.id,
        number: plan.number,
        period: formatPeriod(plan.periodStart, plan.periodEnd),
        status: plan.latestVersion.status as SalesPlanStatus,
        warning:
            plan.warnings.map(code => t(`territories.plans.warning.${code}`)).join('; ') || '—',
    })),
);
type Row = (typeof rows.value)[number];

watch(
    () => tableState.value.pageSize,
    size => {
        state.pageSize.value = size;
    },
);
function open(event: AdvancedDataTableRowClickPayload<Row>): void {
    void router.push(`/sales-plans/${event.row.id}`);
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="state.loading.value"
        :total-items="state.totalItems.value"
        :page="state.page.value"
        data-key="id"
        :row-height-px="52"
        :header-height-px="65"
        :default-filters="{}"
        :empty-message="t('territories.plans.empty')"
        @update:page="state.page.value = $event"
        @reset-page="state.page.value = 1"
        @row-click="open"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="state.failed.value"
                :title="t('territories.plans.loadFailedTitle')"
                :message="t('territories.plans.loadFailedMessage')"
                @retry="state.reload"
            />
            <template v-else>{{
                state.loading.value ? '' : t('territories.plans.empty')
            }}</template>
        </template>
        <template #toolbar-end>
            <MvButton
                v-if="canCreate"
                @click="router.push(`/sales-plans/new?territory=${territoryId}`)"
                >{{ t('territories.plans.create') }}</MvButton
            >
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="SALES_PLAN_STATUS_VARIANT[(data as Row).status] ?? 'neutral'">
                {{ t(`salesPlans.status.${(data as Row).status}`) }}
            </MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>
