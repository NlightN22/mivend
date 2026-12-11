<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import {
    fetchOutsideProducts,
    type CoverageType,
    type OutsideCustomer,
} from '../../api/planCoverage';
import { withEntityOptions } from '../../api/entityFilters';
import { formatDate } from '../../i18n/format';
import type { PlanCoverageState } from '../../composables/usePlanCoverage';
import { useCardTabTable } from '../../composables/useCardTabTable';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildOutsideColumns } from './planCoverageColumns';
import TerritoryProductListDialog from './TerritoryProductListDialog.vue';

const props = defineProps<{
    type: CoverageType;
    state: PlanCoverageState;
    administratorId: string;
}>();
const list = props.state.outside;
const { t, n } = useI18n();
const router = useRouter();

const baseColumns = buildOutsideColumns(props.type);
const columns = computed(() => withEntityOptions(baseColumns));
const viewsKey = `plan-outside-${props.type}`;
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list,
    urlPrefix: 'po',
    defaultSort: { field: props.type === 'product' ? 'outsidePairs' : 'since', dir: 'DESC' },
});

const rows = computed(() =>
    list.items.value.map(item => ({
        id: `${item.territoryId}:${item.counterpartyId}`,
        customer: item.counterpartyName,
        territory: item.territoryName,
        channel: item.channelName,
        since: item.since ? formatDate(item.since) : '—',
        outsidePairs: item.outsidePairs,
        item,
    })),
);
type Row = (typeof rows.value)[number];

const drill = ref<OutsideCustomer | null>(null);
const loadDrill = (page: { search: string; skip: number; take: number }) =>
    fetchOutsideProducts(drill.value as OutsideCustomer, page);
function open(event: AdvancedDataTableRowClickPayload<Row>): void {
    if (props.type === 'product') drill.value = event.row.item;
    else void router.push(`/customers/${event.row.item.counterpartyId}`);
}

function clear(): void {
    list.search.value = '';
    list.conditions.value = [];
}
</script>

<template>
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
        :search="{ filterKey: 'search', placeholder: t('planCoverage.searchCustomer') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('planCoverage.noOutside')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
        @row-click="open"
    >
        <template #cell-customer="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/customers/${(data as Row).item.counterpartyId}`"
                @click.stop
                >{{ (data as Row).customer }}</RouterLink
            >
        </template>
        <template #cell-territory="{ data }">
            <RouterLink
                class="mv-cell-link"
                :to="`/territories/${(data as Row).item.territoryId}?tab=plan`"
                @click.stop
                >{{ (data as Row).territory }}</RouterLink
            >
        </template>
        <template #cell-outsidePairs="{ data }">
            {{ n((data as Row).outsidePairs ?? 0) }}
        </template>
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('planCoverage.failedTitle')"
                :message="t('planCoverage.failedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('planCoverage.noMatch') }}</template>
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
    <TerritoryProductListDialog
        v-if="drill"
        :title="t('planCoverage.drillTitle', { customer: drill.counterpartyName })"
        :load="loadDrill"
        @close="drill = null"
    />
</template>
