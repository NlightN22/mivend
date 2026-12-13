<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvNotice,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import {
    fetchOutsideProducts,
    type CoverageType,
    type OutsidePartner,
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
        id: `${item.territoryId}:${item.partnerId ?? item.partnerNumber ?? item.territoryName}:${item.since}`,
        partner: item.partnerName ?? t('planCoverage.partnerHidden'),
        territory: item.territoryName,
        channel: item.channelName,
        since: item.since ? formatDate(item.since) : '—',
        outsidePairs: item.outsidePairs,
        item,
    })),
);
type Row = (typeof rows.value)[number];

const drill = ref<OutsidePartner | null>(null);
const loadDrill = (page: { search: string; skip: number; take: number }) => {
    const opened = drill.value as OutsidePartner;
    return fetchOutsideProducts(
        { territoryId: opened.territoryId, partnerId: opened.partnerId as string },
        page,
    );
};
function open(event: AdvancedDataTableRowClickPayload<Row>): void {
    if (!event.row.item.partnerId) return;
    if (props.type === 'product') drill.value = event.row.item;
    else void router.push(`/partners/${event.row.item.partnerId}`);
}

function clear(): void {
    list.search.value = '';
    list.conditions.value = [];
}
</script>

<template>
    <MvNotice v-if="list.hidden.value > 0" variant="info">{{
        t('planCoverage.hiddenPartners', { n: list.hidden.value })
    }}</MvNotice>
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
        :search="{ filterKey: 'search', placeholder: t('planCoverage.searchPartner') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('planCoverage.noOutside')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
        @row-click="open"
    >
        <template #cell-partner="{ data }">
            <RouterLink
                v-if="(data as Row).item.partnerId"
                class="mv-cell-id mv-cell-link"
                :to="`/partners/${(data as Row).item.partnerId}`"
                @click.stop
                >{{ (data as Row).partner }}</RouterLink
            >
            <template v-else>{{ (data as Row).partner }}</template>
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
        :title="t('planCoverage.drillTitle', { partner: drill.partnerName })"
        :load="loadDrill"
        @close="drill = null"
    />
</template>
