<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFilterChips, type FilterChip } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useSalesPlansList } from '../../composables/useSalesPlansList';
import {
    ALL_SALES_PLANS,
    BLANK_SALES_PLANS_FILTERS,
    SALES_PLAN_VIEWS,
} from '../../api/salesPlansList';
import { SALES_PLAN_STATUS_VARIANT, type SalesPlanStatus } from '../../api/salesPlans';
import SalesPlansListTable from './SalesPlansListTable.vue';
import { toSalesPlanRows } from './salesPlansRows';

const { t } = useI18n();
const authStore = useAuthStore();
const list = useSalesPlansList();
const rows = computed(() => toSalesPlanRows(list.items.value));

// All first, then the statuses people work with, each coloured like its row badge.
const chips = computed<FilterChip[]>(() => {
    const counts = list.counts.value;
    const loading = list.countsLoading.value;
    const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : undefined;
    return [
        {
            key: ALL_SALES_PLANS,
            label: t('salesPlans.list.all'),
            count: total,
            countLoading: loading,
        },
        ...SALES_PLAN_VIEWS.map(view => ({
            key: view,
            label: t(`salesPlans.status.${view}`),
            variant: SALES_PLAN_STATUS_VARIANT[view as SalesPlanStatus],
            count: counts?.[view] ?? (counts ? 0 : undefined),
            countLoading: loading,
        })),
    ];
});

function selectView(view: string): void {
    list.filters.value = { ...list.filters.value, view };
}
function clearFilters(): void {
    list.filters.value = { ...BLANK_SALES_PLANS_FILTERS };
}
</script>

<template>
    <SalesPlansListTable
        :rows="rows"
        :loading="list.loading.value"
        :failed="list.failed.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        :page-size="list.pageSize.value"
        :filters="list.filters.value"
        :sort="list.sort.value"
        :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        @update:filters="list.filters.value = $event"
        @update:sort="list.sort.value = $event"
        @update:page="list.page.value = $event"
        @update:page-size="list.pageSize.value = $event"
        @clear-filters="clearFilters"
        @retry="list.reload"
    >
        <template #view-chips>
            <MvFilterChips :chips="chips" :active="list.filters.value.view" @select="selectView" />
        </template>
    </SalesPlansListTable>
</template>
