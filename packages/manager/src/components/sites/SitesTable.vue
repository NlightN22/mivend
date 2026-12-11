<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvDateTimeCell,
    MvErrorState,
    MvStatusBadge,
    useDataTableState,
} from '@mivend/ui-kit';
import { BLANK_SITES_FILTERS, checkKey, type SitesFilters } from '../../api/siteRegistry';
import type { SitesListState, SitesSort } from '../../composables/useSitesList';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { withEntityOptions } from '../../api/entityFilters';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildSiteColumns } from './sitesColumns';

const props = defineProps<{ list: SitesListState; administratorId: string }>();
const list = props.list;
const { t } = useI18n();

const baseColumns = buildSiteColumns();
const defaultSort: SitesSort = { field: 'name', dir: 'ASC' };
const columns = computed(() => withEntityOptions(baseColumns));

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `sites-list-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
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

function update(next: Partial<SitesFilters>): void {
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
        list.sort.value = sortFromState(s, baseColumns, defaultSort);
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
    list.items.value.map(site => ({
        id: site.siteId,
        name: site.name,
        number: site.number ?? '',
        address: site.address.trim(),
        counterpartyId: site.counterpartyId,
        customer: site.counterpartyName,
        partners: site.partners,
        partner: site.partners.map(p => p.name).join(', '),
        checks: [...site.defects, ...(site.locationConfirmed ? [] : ['UNCONFIRMED'])],
        check: '',
        lastCheckedAt: (site.lastCheckedAt as string | null) ?? '',
    })),
);
type Row = (typeof rows.value)[number];

const filtersActive = computed(
    () => !!list.filters.value.search || list.filters.value.conditions.length > 0,
);
const emptyText = computed(() => t(filtersActive.value ? 'sites.noMatch' : 'sites.empty'));
const openedWithLink = ['ssearch', 'sfilters', 'ssortField', 'spageSize'].some(
    k => k in useRoute().query,
);

function captureView(): TableViewState {
    return {
        filters: { view: '', ...list.filters.value },
        sort: { ...list.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort as unknown as SitesSort, baseColumns);
    tableState.value.sort = sort;
    list.sort.value = sortFromState(sort, baseColumns, defaultSort);
    list.filters.value = { ...BLANK_SITES_FILTERS, ...state.filters };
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
        :search="{ filterKey: 'search', placeholder: t('sites.searchPlaceholder') }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_SITES_FILTERS }"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="t('sites.loadFailedTitle')"
                :message="t('sites.loadFailedMessage')"
                :retry-label="t('common.retry')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">{{ emptyText }}</div>
        </template>

        <template #toolbar-end>
            <TableViewsMenu
                views-key="sites"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-number="{ data }">{{ (data as Row).number || '—' }}</template>
        <template #cell-customer="{ data }">
            <RouterLink :to="`/customers/${(data as Row).counterpartyId}`">{{
                (data as Row).customer
            }}</RouterLink>
        </template>
        <template #cell-partner="{ data }">
            <template v-if="(data as Row).partners.length">
                <template v-for="(p, i) in (data as Row).partners" :key="p.id">
                    <span v-if="i">, </span>
                    <RouterLink :to="`/partners/${p.id}`">{{ p.name }}</RouterLink>
                </template>
            </template>
            <span v-else class="sites-table__none">{{ t('sites.noPartner') }}</span>
        </template>
        <template #cell-check="{ data }">
            <span v-if="!(data as Row).checks.length" class="sites-table__ok">{{
                t('sites.check.ok')
            }}</span>
            <span v-else class="sites-table__checks">
                <MvStatusBadge
                    v-for="code in (data as Row).checks"
                    :key="code"
                    :variant="code === 'UNCONFIRMED' ? 'neutral' : 'warning'"
                    >{{ t(checkKey(code)) }}</MvStatusBadge
                >
            </span>
        </template>
        <template #cell-lastCheckedAt="{ data }">
            <MvDateTimeCell
                v-if="(data as Row).lastCheckedAt"
                :value="(data as Row).lastCheckedAt"
            />
            <template v-else>—</template>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
a {
    color: var(--el-color-primary);
    text-decoration: none;
}

a:hover,
a:focus-visible {
    text-decoration: underline;
}

.sites-table__none {
    color: var(--app-text-grey);
}

.sites-table__checks {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
</style>
