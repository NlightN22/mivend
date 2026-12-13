<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvSwitch,
    useDataTableState,
} from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useTerritoryMembers } from '../../composables/useTerritoryMembers';
import TerritoryAddMembersDialog from './TerritoryAddMembersDialog.vue';
import TerritoryFillDialog from './TerritoryFillDialog.vue';
import TerritoryTransferDialog from './TerritoryTransferDialog.vue';
import { buildMemberColumns } from './territoryMemberColumns';

const props = defineProps<{
    territoryId: string;
    channelId: string;
    canEdit: boolean;
    territoryType: string;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();

const state = useTerritoryMembers(computed(() => props.territoryId));
const columns = buildMemberColumns();
const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    'territory-members-v1',
    {
        columnOrder: columns.map(c => c.field),
        columnWidths: Object.fromEntries(columns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { search: '' },
        pageSize: state.pageSize.value,
    },
    { columns, allowedFilterKeys: [], externallyOwned: { pageSize: true, filterKeys: ['search'] } },
);

const today = new Date().toLocaleDateString('en-CA');
const rows = computed(() =>
    state.items.value.map(m => ({
        id: m.counterpartyId,
        partnerId: m.partnerId,
        name: m.counterpartyName,
        erpId: m.counterpartyErpId,
        validFrom:
            m.validFrom > today
                ? t('territories.members.scheduled', { date: formatDate(m.validFrom) })
                : formatDate(m.validFrom),
        validTo: m.validTo ? formatDate(m.validTo) : '—',
        // Only a running membership with no scheduled end can be moved.
        open: m.validTo === null && m.validFrom <= today,
    })),
);
type Row = (typeof rows.value)[number];
const adding = ref(false);
const transferring = ref(false);
const filling = ref(props.canEdit && useRoute().query.fill === '1');

const selectedPartnerIds = computed(() => [
    ...new Set(rows.value.filter(r => state.selected.value.has(r.id)).map(r => r.partnerId)),
]);

function onSelected(ids: Set<string>): void {
    state.selected.value = ids;
}
watch(
    () => tableState.value.filters.search,
    value => {
        state.search.value = String(value ?? '');
    },
);
watch(
    () => tableState.value.pageSize,
    size => {
        state.pageSize.value = size;
    },
);
</script>

<template>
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
        :search="{ filterKey: 'search', placeholder: t('territories.members.searchPlaceholder') }"
        :default-filters="{ search: '' }"
        :selectable="canEdit"
        :row-selectable="(row: Row) => row.open"
        :selected-ids="state.selected.value"
        :selection-label="t('territories.members.selected', { n: state.selected.value.size })"
        :empty-message="t('territories.members.empty')"
        @update:selected-ids="onSelected"
        @update:page="state.page.value = $event"
        @reset-page="state.page.value = 1"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="state.failed.value"
                :title="t('territories.members.loadFailedTitle')"
                :message="t('territories.members.loadFailedMessage')"
                @retry="state.reload"
            />
            <template v-else>{{
                state.loading.value ? '' : t('territories.members.empty')
            }}</template>
        </template>

        <template #toolbar-start>
            <MvSwitch
                v-model="state.includeClosed.value"
                :label="t('territories.members.showClosed')"
            />
        </template>
        <template #toolbar-end>
            <MvButton v-if="canEdit" variant="secondary" @click="filling = true">{{
                t('territories.fill.open')
            }}</MvButton>
            <MvButton v-if="canEdit" @click="adding = true">{{
                t('territories.members.add')
            }}</MvButton>
        </template>
        <template v-if="territoryType !== 'product'" #selection-actions>
            <MvButton variant="secondary" @click="transferring = true">{{
                t('territories.members.transfer')
            }}</MvButton>
        </template>
    </MvAdvancedDataTable>

    <TerritoryAddMembersDialog
        v-if="adding"
        :territory-id="territoryId"
        @close="adding = false"
        @added="
            adding = false;
            state.reload();
            emit('changed');
        "
    />

    <TerritoryFillDialog
        v-if="filling"
        :territory-id="territoryId"
        :territory-type="territoryType"
        @close="filling = false"
        @filled="
            state.reload();
            emit('changed');
        "
    />

    <TerritoryTransferDialog
        v-if="transferring"
        :territory-id="territoryId"
        :channel-id="channelId"
        :partner-ids="selectedPartnerIds"
        @close="transferring = false"
        @done="
            transferring = false;
            state.selected.value = new Set();
            state.reload();
            emit('changed');
        "
    />
</template>
