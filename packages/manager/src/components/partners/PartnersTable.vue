<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvDateTimeCell,
    MvErrorState,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
    MvPermissionButton,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import {
    BLANK_PARTNERS_FILTERS,
    hasReviewCondition,
    hasUnassignedCondition,
    toggleUnassignedCondition,
    toggleReviewCondition,
    type PartnersFilters,
} from '../../api/partnersList';
import { reviewReasonKey } from '../../api/partnerStructure';
import type { PartnersListState, PartnersSort } from '../../composables/usePartnersList';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { withEntityOptions } from '../../api/entityFilters';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { usePartnerCommitments } from '../../composables/usePartnerCommitments';
import { partnerCommitmentView } from '../../utils/partnerCommitmentView';
import { usePartnerLifecycleStates } from '../../composables/usePartnerLifecycleStates';
import PartnerLifecycleBadge from './PartnerLifecycleBadge.vue';
import { buildPartnerColumns } from './partnersColumns';

// `nested`: the list of one manager inside their card, without what only the whole list has.
const props = defineProps<{
    list: PartnersListState;
    administratorId: string;
    nested?: boolean;
}>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();
const authStore = useAuthStore();

const canReadCommitments = authStore.hasPermission('ReadCounterparty');
const viewsKey = props.nested ? 'manager-partners' : 'partners';
const baseColumns = buildPartnerColumns(canReadCommitments).filter(
    column => !props.nested || column.field !== 'responsible',
);
const defaultSort: PartnersSort = { field: 'name', dir: 'ASC' };
const columns = computed(() => withEntityOptions(baseColumns));

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `${viewsKey}-list-v1:${props.administratorId}`,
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

function update(next: Partial<PartnersFilters>): void {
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

const commitments = usePartnerCommitments(
    computed(() => list.items.value.map(item => String(item.id))),
    () => canReadCommitments,
);

const lifecycle = usePartnerLifecycleStates(
    computed(() => list.items.value.map(item => String(item.id))),
);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        number: item.number,
        name: item.name,
        responsible: item.responsibleName ?? '',
        status: item.status,
        lifecycleState: lifecycle.byPartner.value.get(String(item.id))?.state ?? '',
        reviewReason: item.reviewReason ?? '',
        counterparties: item.counterpartyCount,
        commitments: commitments.byPartner.value.get(String(item.id)) ?? null,
        createdAt: item.createdAt as string,
    })),
);
type Row = (typeof rows.value)[number];

const filtersActive = computed(
    () => !!list.filters.value.search || list.filters.value.conditions.length > 0,
);
const emptyText = computed(() =>
    t(filtersActive.value ? 'partners.list.noMatch' : 'partners.list.empty'),
);
const reviewOnly = computed(() => hasReviewCondition(list.filters.value.conditions));
const unassignedOnly = computed(() => hasUnassignedCondition(list.filters.value.conditions));
const createGate = usePermissionGate('EditPartners', 'CreatePartner');
const showCreate = computed(() => !props.nested);
const urlPrefix = props.nested ? 'partners.' : 'p';
const openedWithLink = ['search', 'filters', 'sortField', 'pageSize'].some(
    k => `${urlPrefix}${k}` in useRoute().query,
);

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/partners/${event.row.id}`).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}

function captureView(): TableViewState {
    return {
        filters: { view: '', ...list.filters.value },
        sort: { ...list.sort.value },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    const sort = sortToState(state.sort as unknown as PartnersSort, baseColumns);
    tableState.value.sort = sort;
    list.sort.value = sortFromState(sort, baseColumns, defaultSort);
    list.filters.value = { ...BLANK_PARTNERS_FILTERS, ...state.filters };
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
        :search="{ filterKey: 'search', placeholder: t('partners.list.searchPlaceholder') }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_PARTNERS_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('partners.list.loadFailedTitle')"
                :message="t('partners.list.loadFailedMessage')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value" class="partners-empty">
                {{ emptyText }}
                <MvPermissionButton
                    v-if="showCreate && !filtersActive"
                    :allowed="createGate.allowed.value"
                    :reason="createGate.reason.value"
                    @click="router.push('/partners/new')"
                    >{{ t('partners.list.create') }}</MvPermissionButton
                >
            </div>
        </template>

        <template #toolbar-end>
            <MvPermissionButton
                v-if="showCreate"
                :allowed="createGate.allowed.value"
                :reason="createGate.reason.value"
                @click="router.push('/partners/new')"
                >{{ t('partners.list.create') }}</MvPermissionButton
            >
            <MvButton
                :variant="reviewOnly ? 'primary' : 'secondary'"
                :aria-pressed="reviewOnly"
                @click="
                    update({ conditions: toggleReviewCondition(list.filters.value.conditions) })
                "
                >{{ t('partners.list.needsReview') }}</MvButton
            >
            <MvButton
                v-if="!nested"
                :variant="unassignedOnly ? 'primary' : 'secondary'"
                :aria-pressed="unassignedOnly"
                @click="
                    update({
                        conditions: toggleUnassignedCondition(list.filters.value.conditions),
                    })
                "
                >{{ t('partners.list.unassigned') }}</MvButton
            >
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-responsible="{ data }">{{ (data as Row).responsible || '—' }}</template>
        <template #cell-createdAt="{ data }">
            <MvDateTimeCell :value="(data as Row).createdAt" />
        </template>
        <template #cell-reviewReason="{ data }">
            <MvStatusBadge v-if="(data as Row).reviewReason" variant="warning">{{
                t(reviewReasonKey((data as Row).reviewReason))
            }}</MvStatusBadge>
            <template v-else>—</template>
        </template>
        <template #cell-commitments="{ data }">
            <template v-if="(data as Row).commitments">
                <MvStatusBadge
                    :variant="partnerCommitmentView((data as Row).commitments!).variant"
                    >{{
                        t(
                            `contracts.commitments.fulfilment.state.${partnerCommitmentView((data as Row).commitments!).key}`,
                        )
                    }}</MvStatusBadge
                >
            </template>
            <MvStatusBadge v-else-if="commitments.failed.value" variant="neutral">{{
                t('contracts.commitments.fulfilment.state.NO_DATA')
            }}</MvStatusBadge>
        </template>
        <template #cell-lifecycleState="{ data }">
            <PartnerLifecycleBadge
                v-if="(data as Row).lifecycleState"
                :state="(data as Row).lifecycleState"
            />
            <template v-else>—</template>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as Row).status === 'active' ? 'success' : 'neutral'">{{
                t(`partners.status.${(data as Row).status}`)
            }}</MvStatusBadge>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.partners-empty {
    display: flex;
    align-items: center;
    gap: 16px;
}
</style>
