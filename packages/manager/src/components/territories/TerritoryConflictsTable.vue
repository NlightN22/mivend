<script setup lang="ts">
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import type { PagedWorklistState } from '../../composables/usePagedWorklist';
import PartnerNameLink from '../partners/PartnerNameLink.vue';

interface ConflictRow {
    id: string;
    partner: string;
    partnerId: string;
    channel: string;
    member: string;
    territories: string;
    [field: string]: unknown;
}

const props = defineProps<{
    list: PagedWorklistState<unknown>;
    columns: AdvancedDataTableColumn[];
    rows: ConflictRow[];
    storageKey: string;
}>();
const list = props.list;
const { t } = useI18n();

const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    props.storageKey,
    {
        columnOrder: props.columns.map(c => c.field),
        columnWidths: Object.fromEntries(props.columns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: {},
        pageSize: list.pageSize.value,
    },
    {
        columns: props.columns,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: [] },
    },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :conditions="list.conditions.value"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :default-filters="{}"
        :empty-message="t('territoryConflicts.empty')"
        @update:conditions="list.conditions.value = $event"
        @clear-filters="list.conditions.value = []"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="t('territoryConflicts.loadFailedTitle')"
                :message="t('territoryConflicts.loadFailedMessage')"
                :retry-label="t('common.retry')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">{{ t('territoryConflicts.empty') }}</div>
        </template>
        <template #cell-partner="{ data }">
            <PartnerNameLink
                :name="(data as ConflictRow).partner"
                :partner="{
                    id: (data as ConflictRow).partnerId,
                    name: (data as ConflictRow).partner,
                }"
            />
        </template>
        <template #cell-territories="{ data }">
            <span :title="(data as ConflictRow).territories">{{
                (data as ConflictRow).territories
            }}</span>
        </template>
    </MvAdvancedDataTable>
</template>
