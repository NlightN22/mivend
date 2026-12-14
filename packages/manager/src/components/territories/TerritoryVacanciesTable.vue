<script setup lang="ts">
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableColumn,
} from '@mivend/ui-kit';
import type { PagedWorklistState } from '../../composables/usePagedWorklist';

interface VacancyRow {
    id: string;
    position: string;
    heads: string;
    since: string;
    territories: string;
    [field: string]: unknown;
}

const props = defineProps<{
    list: PagedWorklistState<unknown>;
    columns: AdvancedDataTableColumn[];
    rows: VacancyRow[];
    storageKey: string;
    canEdit: boolean;
    forbidden: boolean;
}>();
const emit = defineEmits<{ appoint: [id: string] }>();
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
        :empty-message="t('positions.vacancies.empty')"
        @update:conditions="list.conditions.value = $event"
        @clear-filters="list.conditions.value = []"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="t('positions.vacancies.loadFailedTitle')"
                :message="
                    forbidden
                        ? t('positions.vacancies.forbidden')
                        : t('positions.vacancies.loadFailedMessage')
                "
                :retry-label="t('common.retry')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">
                {{
                    list.conditions.value.length
                        ? t('positions.vacancies.noMatch')
                        : t('positions.vacancies.empty')
                }}
            </div>
        </template>
        <template #cell-actions="{ data }">
            <MvButton
                v-if="canEdit"
                size="sm"
                variant="secondary"
                @click="emit('appoint', (data as VacancyRow).id)"
                >{{ t('positions.appoint.save') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
</template>
