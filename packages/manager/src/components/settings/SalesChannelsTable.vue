<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvFilterChips,
    MvNotice,
    MvStatusBadge,
    useDataTableState,
    type AdvancedDataTableColumn,
    type FilterChip,
} from '@mivend/ui-kit';
import { useSalesChannelList, type ChannelView } from '../../composables/useSalesChannelList';
import type { SalesChannel } from '../../api/salesChannels';
import { tr } from '../../utils/lazyLabels';
import SalesChannelFormModal from './SalesChannelFormModal.vue';

const { t } = useI18n();
const list = useSalesChannelList();
const formChannel = ref<SalesChannel | null>(null);
const formOpen = ref(false);

const NOT_FILTERED = { type: 'none' } as const;
const col = (field: string): string => tr(`salesChannels.columns.${field}`);
const COLUMNS: AdvancedDataTableColumn[] = [
    {
        field: 'name',
        get header() {
            return col('name');
        },
        width: 320,
        priority: 10,
        minWidth: 160,
        required: true,
        filterConfig: NOT_FILTERED,
        mobile: { primary: true },
    },
    {
        field: 'territories',
        get header() {
            return col('territories');
        },
        width: 130,
        priority: 5,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
    },
    {
        field: 'status',
        get header() {
            return col('status');
        },
        width: 130,
        priority: 8,
        minWidth: 100,
        filterConfig: NOT_FILTERED,
        mobile: { badge: true },
    },
    {
        field: 'actions',
        header: '',
        width: 220,
        priority: 7,
        minWidth: 180,
        align: 'end',
        filterConfig: NOT_FILTERED,
    },
];

type Row = {
    id: string;
    name: string;
    territories: number;
    active: boolean;
    channel: SalesChannel;
};
const rows = computed<Row[]>(() =>
    list.visible.value.map(channel => ({
        id: channel.id,
        name: channel.name,
        territories: channel.territoryCount,
        active: channel.active,
        channel,
    })),
);

const chips = computed<FilterChip[]>(() =>
    (['all', 'active', 'inactive'] as ChannelView[]).map(key => ({
        key,
        label: t(`salesChannels.chips.${key}`),
        count: list.counts.value[key],
        countLoading: list.loading.value,
    })),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    'sales-channels-v1',
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { search: '' },
        pageSize: 50,
    },
    { columns: COLUMNS, allowedFilterKeys: [], externallyOwned: { filterKeys: ['search'] } },
);
watch(
    () => tableState.value.filters.search,
    value => {
        if (value !== list.search.value) list.search.value = value;
    },
);

function openForm(channel: SalesChannel | null): void {
    formChannel.value = channel;
    formOpen.value = true;
}
function saved(): void {
    formOpen.value = false;
    list.reload();
}
</script>

<template>
    <MvNotice v-if="list.actionFailed.value" variant="warning">{{
        t('salesChannels.actionFailed')
    }}</MvNotice>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="COLUMNS"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="rows.length"
        :page="1"
        data-key="id"
        :row-height-px="56"
        :header-height-px="56"
        :search="{ filterKey: 'search', placeholder: t('salesChannels.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :empty-message="t('salesChannels.empty')"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('salesChannels.loadFailedTitle')"
                :message="t('salesChannels.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('salesChannels.empty') }}</template>
        </template>
        <template #toolbar-start>
            <MvFilterChips
                :chips="chips"
                :active="list.view.value"
                @select="list.view.value = $event as ChannelView"
            />
        </template>
        <template #toolbar-end>
            <MvButton @click="openForm(null)">{{ t('salesChannels.create') }}</MvButton>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as Row).active ? 'success' : 'neutral'">{{
                t(`salesChannels.status.${(data as Row).active ? 'active' : 'inactive'}`)
            }}</MvStatusBadge>
        </template>
        <template #cell-actions="{ data }">
            <div class="channel-actions">
                <MvButton variant="secondary" size="sm" @click="openForm((data as Row).channel)">{{
                    t('salesChannels.rename')
                }}</MvButton>
                <MvButton
                    variant="ghost"
                    size="sm"
                    @click="list.toggleActive((data as Row).channel)"
                    >{{
                        t(`salesChannels.${(data as Row).active ? 'deactivate' : 'activate'}`)
                    }}</MvButton
                >
            </div>
        </template>
    </MvAdvancedDataTable>
    <SalesChannelFormModal
        v-if="formOpen"
        :channel="formChannel"
        @close="formOpen = false"
        @saved="saved"
    />
</template>

<style scoped>
.channel-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
}
</style>
