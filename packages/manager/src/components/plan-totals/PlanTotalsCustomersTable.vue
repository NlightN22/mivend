<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvNotice,
    MvFilterChips,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import { TOTAL_VIEWS, type CustomerTotal } from '../../api/customerPlanTotals';
import { withEntityOptions } from '../../api/entityFilters';
import { useCardTabTable } from '../../composables/useCardTabTable';
import { useCurrency } from '../../composables/useCurrency';
import type { PlanCoverageListState } from '../../composables/usePlanCoverageList';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildCustomerTotalColumns } from './planTotalColumns';
import PlanTotalMarks from './PlanTotalMarks.vue';
import PlanTotalPartsDialog from './PlanTotalPartsDialog.vue';

const props = defineProps<{
    list: PlanCoverageListState<CustomerTotal>;
    administratorId: string;
}>();
const list = props.list;
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const baseColumns = buildCustomerTotalColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const viewsKey = 'plan-totals-customers';
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list,
    urlPrefix: 'ct',
    defaultSort: { field: 'total', dir: 'DESC' },
});

const money = (value: number | null): string => (value === null ? '—' : formatMinorExact(value));
const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.partnerId,
        customer: item.partnerName ?? t('planCoverage.partnerHidden'),
        total: money(item.total),
        primaryAmount: money(item.primaryAmount),
        productAmount: money(item.productAmount),
        item,
    })),
);
type Row = (typeof rows.value)[number];
const chips = computed(() =>
    TOTAL_VIEWS.map(key => ({ key, label: t(`planTotals.views.${key}`) })),
);
const opened = ref<CustomerTotal | null>(null);
const open = (event: AdvancedDataTableRowClickPayload<Row>): void => {
    opened.value = event.row.item;
};
function clear(): void {
    list.search.value = '';
    list.conditions.value = [];
}
</script>

<template>
    <MvNotice v-if="list.hidden.value > 0" variant="info">{{
        t('planTotals.hiddenPartners', { n: list.hidden.value })
    }}</MvNotice>
    <MvFilterChips :chips="chips" :active="list.view.value" @select="list.view.value = $event" />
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
        :search="{ filterKey: 'search', placeholder: t('planTotals.searchCustomer') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('planTotals.noCustomers')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
        @row-click="open"
    >
        <template #cell-customer="{ data }">
            <RouterLink
                v-if="(data as Row).item.partnerName"
                class="mv-cell-id mv-cell-link"
                :to="`/partners/${(data as Row).id}`"
                @click.stop
                >{{ (data as Row).customer }}</RouterLink
            >
            <template v-else>{{ (data as Row).customer }}</template>
        </template>
        <template #cell-marks="{ data }">
            <PlanTotalMarks
                :flags="(data as Row).item"
                :uncovered="
                    (data as Row).item.missingPrimary
                        ? 0
                        : (data as Row).item.uncoveredMonths.length
                "
            />
        </template>
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('planTotals.failedTitle')"
                :message="t('planTotals.failedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('planTotals.noCustomers') }}</template>
        </template>
        <template #toolbar-end>
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>
    </MvAdvancedDataTable>
    <PlanTotalPartsDialog v-if="opened" :partner="opened" @close="opened = null" />
</template>
