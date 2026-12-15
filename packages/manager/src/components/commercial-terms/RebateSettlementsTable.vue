<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    MvStatusBadge,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import { BLANK_REGISTER_FILTERS, type RebateSettlementRow } from '../../api/rebateRegister';
import { withEntityOptions } from '../../api/entityFilters';
import { formatDate, formatMoney } from '../../i18n/format';
import type { RegisterListState } from '../../composables/useRebateRegisterList';
import { useRegisterTableState } from '../../composables/useRegisterTableState';
import { rebateSettlementLink, rebateSourceLink } from '../../utils/relatedDocuments';
import { REBATE_TRANSFER_VARIANT } from '../../utils/rebateView';
import { REBATE_KIND_VARIANT, REBATE_REVIEW_VARIANT } from '../../utils/rebateRegisterView';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildSettlementColumns } from './rebateColumns';

const props = defineProps<{
    list: RegisterListState<RebateSettlementRow>;
    administratorId: string;
    defaultSort: { field: string; dir: 'ASC' | 'DESC' };
}>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();

const baseColumns = buildSettlementColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const { tableState, update, captureView, applyView } = useRegisterTableState(
    `rebate-settlements-v2:${props.administratorId}`,
    list,
    baseColumns,
    props.defaultSort,
);

const filtersActive = computed(
    () => !!list.filters.value.search || list.filters.value.conditions.length > 0,
);
const emptyText = computed(() =>
    t(
        filtersActive.value
            ? 'commercialTerms.settlements.noMatch'
            : 'commercialTerms.settlements.empty',
    ),
);
const openedWithLink = ['rstsearch', 'rstfilters', 'rstsortField', 'rstpageSize'].some(
    k => k in useRoute().query,
);

const rows = computed(() =>
    list.items.value.map(item => ({ ...item, partner: item.partnerName ?? '' })),
);
type Row = (typeof rows.value)[number];

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = rebateSettlementLink(event.row.uuid);
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey)
        window.open(router.resolve(href).href, '_blank', 'noopener');
    else void router.push(href);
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
        data-key="uuid"
        :row-height-px="56"
        :header-height-px="65"
        :search="{
            filterKey: 'search',
            placeholder: t('commercialTerms.settlements.searchPlaceholder'),
        }"
        :conditions="list.filters.value.conditions"
        :default-filters="{ search: '' }"
        :empty-message="emptyText"
        data-testid="rebate-settlements-table"
        @update:conditions="update({ conditions: $event })"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_REGISTER_FILTERS }"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :retry-label="t('common.retry')"
                :title="t('commercialTerms.rebates.loadFailedTitle')"
                :message="t('commercialTerms.rebates.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else-if="!list.loading.value">{{ emptyText }}</template>
        </template>

        <template #toolbar-end>
            <TableViewsMenu
                views-key="rebate-settlements"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-partner="{ data }">{{ (data as Row).partner || '—' }}</template>
        <template #cell-recipient="{ data }">{{ (data as Row).recipient?.name ?? '—' }}</template>
        <template #cell-periodFrom="{ data }">{{ formatDate((data as Row).periodFrom) }}</template>
        <template #cell-periodTo="{ data }">{{ formatDate((data as Row).periodTo) }}</template>
        <template #cell-sourceNumber="{ data }">
            <RouterLink
                :to="rebateSourceLink((data as Row).sourceKind, (data as Row).sourceUuid)"
                >{{
                    t(
                        (data as Row).sourceKind === 'program'
                            ? 'commercialTerms.settlements.sourceProgram'
                            : 'commercialTerms.settlements.sourceAgreement',
                        { number: (data as Row).sourceNumber },
                    )
                }}</RouterLink
            >
        </template>
        <template #cell-factBase="{ data }">{{
            formatMoney((data as Row).factBase, (data as Row).currency)
        }}</template>
        <template #cell-amount="{ data }">{{
            formatMoney((data as Row).amount, (data as Row).currency)
        }}</template>
        <template #cell-kind="{ data }">
            <MvStatusBadge
                :variant="
                    REBATE_KIND_VARIANT[(data as Row).kind as keyof typeof REBATE_KIND_VARIANT] ??
                    'neutral'
                "
                >{{ t(`rebatePages.settlement.kinds.${(data as Row).kind}`) }}</MvStatusBadge
            >
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge
                :variant="
                    REBATE_REVIEW_VARIANT[
                        (data as Row).status as keyof typeof REBATE_REVIEW_VARIANT
                    ] ?? 'neutral'
                "
                >{{
                    t(`rebatePages.settlement.statusNames.${(data as Row).status}`)
                }}</MvStatusBadge
            >
        </template>
        <template #cell-erpTransferStatus="{ data }">
            <MvStatusBadge
                :variant="REBATE_TRANSFER_VARIANT[(data as Row).erpTransferStatus] ?? 'neutral'"
                >{{
                    t(`partners.rebate.transfer.${(data as Row).erpTransferStatus}`)
                }}</MvStatusBadge
            >
        </template>
    </MvAdvancedDataTable>
</template>
