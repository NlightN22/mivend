<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvDateTimeCell,
    MvErrorState,
    MvStatusBadge,
    formatDocumentNumber,
    useDataTableState,
    type AdvancedDataTableColumn,
    type AdvancedDataTableRowClickPayload,
    MvPermissionButton,
} from '@mivend/ui-kit';
import {
    DISCOUNT_STATUS_BADGE_VARIANT,
    camelKey,
    fetchFacets,
    type DiscountStatus,
} from '../../api/discounts';
import {
    BLANK_MARKETING_FILTERS,
    restoreMarketingFilters,
    type MarketingFilters,
    type MarketingSort,
} from '../../api/marketingList';
import type { MarketingListState } from '../../composables/useMarketingList';
import type { TableViewState } from '../../composables/tableViewState';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { useCurrency } from '../../composables/useCurrency';
import { formatDate } from '../../i18n/format';
import TableViewsMenu from '../TableViewsMenu.vue';
import { useCounterpartyPartners } from '../../composables/useCounterpartyPartners';
import PartnerCell from '../partners/PartnerCell.vue';
import { buildMarketingColumns, MARKETING_HIDDEN_BY_DEFAULT } from './marketingColumns';

const props = defineProps<{
    list: MarketingListState;
    administratorId: string;
    canCreate: boolean;
}>();
const emit = defineEmits<{ new: [] }>();
const list = props.list;
const { t } = useI18n();
const createGate = usePermissionGate('ManageMarketingActivity');
const { formatMinor } = useCurrency();
const router = useRouter();

const partners = useCounterpartyPartners(() =>
    list.items.value.flatMap(item => item.counterpartyIds ?? []),
);

const baseColumns = buildMarketingColumns();
const defaultSort: MarketingSort = { field: 'createdAt', dir: 'DESC' };
const groupOptions = ref<{ value: string; label: string }[]>([]);
onMounted(async () => {
    try {
        const byCode = new Map<string, string>();
        for (const v of (await fetchFacets()).flatMap(f => f.values)) byCode.set(v.code, v.name);
        groupOptions.value = [...byCode]
            .map(([value, label]) => ({ value, label }))
            .sort((x, y) => x.label.localeCompare(y.label));
    } catch (e) {
        console.warn('[marketing] could not load the product groups:', e);
    }
});
const groupNames = computed(() => new Map(groupOptions.value.map(o => [o.value, o.label])));
const columns = computed<AdvancedDataTableColumn[]>(() =>
    baseColumns.map(c =>
        c.field === 'productGroup' ? { ...c, filterOptions: groupOptions.value } : c,
    ),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `marketing-list-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [...MARKETING_HIDDEN_BY_DEFAULT],
        sort: sortToState(list.sort.value, baseColumns),
        filters: { search: list.filters.value.search },
        pageSize: list.pageSize.value,
    },
    {
        columns: baseColumns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);
tableState.value.sort = sortToState(list.sort.value, baseColumns);

function update(next: Partial<MarketingFilters>): void {
    list.filters.value = { ...list.filters.value, ...next };
}
watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== list.filters.value.search) update({ search: String(search) });
    },
);
watch(
    () => list.filters.value.search,
    search => {
        if (search !== tableState.value.filters.search) tableState.value.filters.search = search;
    },
);
watch(
    () => tableState.value.sort,
    s => {
        list.sort.value = sortFromState(s, baseColumns, defaultSort) as MarketingSort;
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

const rows = computed(() =>
    list.items.value.map(item => ({
        ...item,
        group: item.productGroup
            ? (groupNames.value.get(item.productGroup) ?? item.productGroup)
            : '',
    })),
);
type Row = (typeof rows.value)[number];

const filtersActive = computed(
    () =>
        !!list.filters.value.search ||
        list.filters.value.view !== 'all' ||
        list.filters.value.conditions.length > 0,
);
const emptyText = computed(() =>
    t(filtersActive.value ? 'marketing.list.noMatch' : 'marketing.list.empty'),
);
const openedWithLink = ['msearch', 'mview', 'mfilters', 'msortField', 'mpageSize'].some(
    k => k in useRoute().query,
);

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/commercial-terms/marketing/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function captureView(): TableViewState {
    return {
        filters: { ...list.filters.value },
        sort: { ...list.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort, baseColumns);
    tableState.value.sort = sort;
    list.sort.value = sortFromState(sort, baseColumns, defaultSort) as MarketingSort;
    list.filters.value = restoreMarketingFilters(state.filters);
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
        :search="{ filterKey: 'search', placeholder: t('marketing.list.searchPlaceholder') }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: BLANK_MARKETING_FILTERS.search }"
        :empty-message="emptyText"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_MARKETING_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :retry-label="t('common.retry')"
                :title="t('marketing.list.loadFailedTitle')"
                :message="t('marketing.list.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : emptyText }}</template>
        </template>

        <template #toolbar-start>
            <slot name="view-chips" />
        </template>
        <template #toolbar-end>
            <MvPermissionButton
                :allowed="canCreate"
                :reason="createGate.reason.value"
                size="sm"
                @click="emit('new')"
                >{{ t('marketing.list.create') }}</MvPermissionButton
            >
            <TableViewsMenu
                views-key="marketing"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-number="{ data }">
            <span class="mv-cell-id">{{ formatDocumentNumber((data as Row).number) }}</span>
        </template>
        <template #cell-title="{ data }">
            <span class="mv-cell-primary" :title="(data as Row).title">{{
                (data as Row).title
            }}</span>
        </template>
        <template #cell-goal="{ data }">
            <span class="mv-cell-secondary" :title="(data as Row).goal ?? ''">{{
                (data as Row).goal || '—'
            }}</span>
        </template>
        <template #cell-partner="{ data }">
            <PartnerCell
                :counterparty-ids="(data as Row).counterpartyIds ?? []"
                :partners="partners"
                :label="(data as Row).partnerNames || '—'"
            />
        </template>
        <template #cell-budget="{ data }">{{
            (data as Row).budget === null ? '—' : formatMinor((data as Row).budget as number)
        }}</template>
        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="String((data as Row).createdAt)" />
        </template>
        <template #cell-kind="{ data }">{{ t(`marketing.kind.${(data as Row).kind}`) }}</template>
        <template #cell-productGroup="{ data }">{{ (data as Row).group || '—' }}</template>
        <template #cell-percent="{ data }">{{ (data as Row).percent }}%</template>
        <template #cell-scope="{ data }">{{
            t(`marketing.scope.${(data as Row).scope}`)
        }}</template>
        <template #cell-periodFrom="{ data }">{{
            formatDate(String((data as Row).periodFrom))
        }}</template>
        <template #cell-periodTo="{ data }">{{
            formatDate(String((data as Row).periodTo))
        }}</template>
        <template #cell-status="{ data }">
            <MvStatusBadge
                :variant="DISCOUNT_STATUS_BADGE_VARIANT[(data as Row).status as DiscountStatus]"
                >{{ t(`discounts.status.${camelKey((data as Row).status)}`) }}</MvStatusBadge
            >
        </template>
    </MvAdvancedDataTable>
</template>
