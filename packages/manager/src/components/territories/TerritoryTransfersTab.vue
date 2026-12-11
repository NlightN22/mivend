<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvNotice,
    MvStatusBadge,
    useDataTableState,
} from '@mivend/ui-kit';
import { canCancelTransfer, transferStatusVariant } from '../../api/territoryTransfers';
import { useTerritoryTransfers } from '../../composables/useTerritoryTransfers';
import { formatDate } from '../../i18n/format';
import { buildTransferColumns } from './territoryTransferColumns';

const props = defineProps<{ territoryId: string; canEdit: boolean; territoryType: string }>();
const emit = defineEmits<{ changed: [] }>();
const { t, te } = useI18n();
const state = useTerritoryTransfers(
    computed(() => props.territoryId),
    () => emit('changed'),
);
const columns = buildTransferColumns(props.territoryType === 'product');
const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    'territory-transfers-v1',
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

// A request carries a real day only once it is applied; until then the move takes the day of the decision.
function movedOn(status: string, day: string): string {
    if (status === 'approved') return formatDate(day);
    return status === 'draft' || status === 'submitted'
        ? t('territories.transfers.onApproval')
        : '—';
}

const rows = computed(() =>
    state.items.value.map(r => ({
        id: r.id,
        number: r.number,
        route: `${r.fromTerritoryName} → ${r.toTerritoryName}`,
        count: String(r.kind === 'product' ? r.productCount : r.counterpartyCount),
        effectiveDate: movedOn(r.status, r.effectiveDate),
        status: r.status,
        approvalUrl: r.approvalUrl ?? null,
        cancellable: props.canEdit && canCancelTransfer(r.status),
    })),
);
type Row = (typeof rows.value)[number];
const statusLabel = (status: string): string =>
    te(`territories.transfers.status.${status}`)
        ? t(`territories.transfers.status.${status}`)
        : status;

watch(
    () => tableState.value.pageSize,
    size => {
        state.pageSize.value = size;
    },
);
</script>

<template>
    <MvNotice v-if="state.cancelFailed.value" variant="warning">{{
        t('territories.transfers.cancelFailed')
    }}</MvNotice>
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
        :empty-message="t('territories.transfers.empty')"
        @update:page="state.page.value = $event"
        @reset-page="state.page.value = 1"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="state.failed.value"
                :title="t('territories.transfers.loadFailedTitle')"
                :message="t('territories.transfers.loadFailedMessage')"
                @retry="state.reload"
            />
            <template v-else>{{
                state.loading.value ? '' : t('territories.transfers.empty')
            }}</template>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="transferStatusVariant((data as Row).status)">{{
                statusLabel((data as Row).status)
            }}</MvStatusBadge>
        </template>
        <template #cell-approval="{ data }">
            <a
                v-if="(data as Row).approvalUrl"
                :href="(data as Row).approvalUrl ?? undefined"
                target="_blank"
                rel="noopener noreferrer"
                >{{ t('territories.transfers.openApproval') }}</a
            >
            <template v-else>—</template>
        </template>
        <template #cell-actions="{ data }">
            <MvButton
                v-if="(data as Row).cancellable"
                variant="secondary"
                @click="state.cancel((data as Row).id)"
                >{{ t('territories.transfers.cancel') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
</template>
