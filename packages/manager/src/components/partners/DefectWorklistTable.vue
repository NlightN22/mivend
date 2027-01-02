<script setup lang="ts">
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableColumn,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import type { PagedWorklistState } from '../../composables/usePagedWorklist';

interface DefectRow {
    id: string;
    href?: string;
    [field: string]: unknown;
}

const props = defineProps<{
    list: PagedWorklistState<unknown>;
    columns: AdvancedDataTableColumn[];
    rows: DefectRow[];
    linkField?: string;
    storageKey: string;
    emptyText: string;
    noMatchText: string;
    failedTitle: string;
    failedMessage: string;
}>();
const list = props.list;
const router = useRouter();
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

function onRowClick(event: AdvancedDataTableRowClickPayload<DefectRow>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    if (!event.row.href) return;
    const href = router.resolve(event.row.href).href;
    const mouse = event.originalEvent as MouseEvent;
    if (mouse.ctrlKey || mouse.metaKey) window.open(href, '_blank', 'noopener');
    else void router.push(href);
}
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
        :empty-message="emptyText"
        @update:conditions="list.conditions.value = $event"
        @clear-filters="list.conditions.value = []"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :title="failedTitle"
                :message="failedMessage"
                :retry-label="t('common.retry')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">
                {{ list.conditions.value.length ? noMatchText : emptyText }}
            </div>
        </template>
        <template v-if="$slots['toolbar-end']" #toolbar-end><slot name="toolbar-end" /></template>
        <template v-if="$slots['cell-actions']" #cell-actions="{ data }">
            <slot name="cell-actions" :row="data as DefectRow" />
        </template>
        <template v-if="linkField" #[`cell-${linkField}`]="{ data }">
            <RouterLink :to="(data as DefectRow).href ?? ''">{{
                (data as DefectRow)[linkField]
            }}</RouterLink>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
a {
    color: var(--app-nav-accent);
    text-decoration: none;
}

a:hover,
a:focus-visible {
    text-decoration: underline;
}
</style>
