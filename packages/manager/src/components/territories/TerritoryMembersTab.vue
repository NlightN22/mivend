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
import type { TerritoryMemberItem } from '../../api/territories';
import { useTerritoryMembers } from '../../composables/useTerritoryMembers';
import TerritoryAddMembersDialog from './TerritoryAddMembersDialog.vue';
import TerritoryPartnerCounterparties from './TerritoryPartnerCounterparties.vue';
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
    'territory-members-v2',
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
        id: m.id,
        partnerId: m.partnerId,
        name: m.partnerName ?? '',
        number: m.partnerNumber ?? '',
        kind: t(`territories.type.${m.kind}`),
        member: m,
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
const viewing = ref<TerritoryMemberItem | null>(null);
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

        <template #cell-name="{ data }">
            <RouterLink v-if="(data as Row).name" :to="`/partners/${(data as Row).partnerId}`">{{
                (data as Row).name
            }}</RouterLink>
            <span v-else class="territory-members__hidden">{{
                t('territories.members.hiddenPartner')
            }}</span>
        </template>
        <template #cell-counterparties="{ data }">
            <MvButton
                v-if="(data as Row).member.visibleCounterpartyCount !== null"
                variant="ghost"
                native-type="button"
                @click="viewing = (data as Row).member"
                >{{
                    t(
                        (data as Row).member.hiddenCounterpartyCount
                            ? 'territories.members.behind.cellHidden'
                            : 'territories.members.behind.cell',
                        {
                            visible: (data as Row).member.visibleCounterpartyCount,
                            hidden: (data as Row).member.hiddenCounterpartyCount,
                        },
                    )
                }}</MvButton
            >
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

    <TerritoryPartnerCounterparties v-if="viewing" :member="viewing" @close="viewing = null" />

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

<style scoped>
.territory-members__hidden {
    color: var(--app-text-grey);
}
</style>
