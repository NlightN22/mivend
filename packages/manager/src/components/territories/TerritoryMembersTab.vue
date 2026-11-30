<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvButton,
    MvDateField,
    MvErrorState,
    MvFormField,
    MvModal,
    MvNotice,
    MvSwitch,
    useDataTableState,
} from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useTerritoryMembers } from '../../composables/useTerritoryMembers';
import TerritoryAddMembersDialog from './TerritoryAddMembersDialog.vue';
import TerritoryFillDialog from './TerritoryFillDialog.vue';
import { buildMemberColumns } from './territoryMemberColumns';

const props = defineProps<{ territoryId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();

const state = useTerritoryMembers(
    computed(() => props.territoryId),
    () => emit('changed'),
);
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

const rows = computed(() =>
    state.items.value.map(m => ({
        id: m.counterpartyId,
        name: m.counterpartyName,
        erpId: m.counterpartyErpId,
        validFrom: formatDate(m.validFrom),
        validTo: m.validTo ? formatDate(m.validTo) : '—',
        open: m.validTo === null,
    })),
);
type Row = (typeof rows.value)[number];
const adding = ref(false);
const filling = ref(props.canEdit && useRoute().query.fill === '1');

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
        <template #selection-actions>
            <MvButton variant="secondary" @click="state.closeOpen.value = true">{{
                t('territories.members.close')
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
        @close="filling = false"
        @filled="
            filling = false;
            state.reload();
            emit('changed');
        "
    />

    <MvModal
        v-if="state.closeOpen.value"
        :title="t('territories.members.closeTitle')"
        :close-label="t('territories.closeDialog')"
        @close="state.closeOpen.value = false"
    >
        <form class="territory-dialog" novalidate @submit.prevent="state.confirmClose">
            <p>{{ t('territories.members.closeHint', { n: state.selected.value.size }) }}</p>
            <MvFormField
                :label="t('territories.members.validTo')"
                :error="state.closeDateInvalid.value ? t('territories.dateInvalid') : undefined"
            >
                <MvDateField v-model="state.closeDate.value" />
            </MvFormField>
            <MvNotice v-if="state.closeFailed.value" variant="warning">{{
                t('territories.members.closeFailed')
            }}</MvNotice>
            <div class="territory-dialog__actions">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="state.closeOpen.value = false"
                    >{{ t('common.cancel') }}</MvButton
                >
                <MvButton native-type="submit" :loading="state.closing.value">{{
                    t('territories.members.closeConfirm')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 20px 20px;
}

.territory-dialog__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
