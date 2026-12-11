<script setup lang="ts">
import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvErrorState,
    useDataTableState,
    type AdvancedDataTableRowClickPayload,
} from '@mivend/ui-kit';
import { addressSourceKey, defectKey } from '../../api/partnerSites';
import type { SiteDefectsState } from '../../composables/useSiteDefects';
import { buildSiteDefectColumns } from './siteDefectsColumns';

const props = defineProps<{ list: SiteDefectsState; administratorId: string }>();
const list = props.list;
const { t } = useI18n();
const router = useRouter();
const columns = buildSiteDefectColumns();

const { state: tableState } = useDataTableState<{ [key: string]: unknown }>(
    `site-defects-v1:${props.administratorId}`,
    {
        columnOrder: columns.map(c => c.field),
        columnWidths: Object.fromEntries(columns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: {},
        pageSize: list.pageSize.value,
    },
    { columns, allowedFilterKeys: [], externallyOwned: { pageSize: true, filterKeys: [] } },
);
watch(
    () => tableState.value.pageSize,
    size => {
        list.pageSize.value = size;
    },
);

const rows = computed(() =>
    list.items.value.map(site => ({
        id: String(site.siteId),
        address: site.address.trim() || t(defectKey('NO_ADDRESS')),
        problem: site.defects.map(d => t(defectKey(d))).join(', '),
        ownerId: String(site.counterpartyId),
        owner: site.counterpartyName,
        source: t(addressSourceKey(site.addressSource)),
    })),
);
type Row = (typeof rows.value)[number];

function onRowClick(event: AdvancedDataTableRowClickPayload<Row>): void {
    const target = event.originalEvent.target;
    if (target instanceof Element && target.closest('a, button')) return;
    const href = router.resolve(`/customers/${event.row.ownerId}`).href;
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
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :default-filters="{}"
        :empty-message="t('partners.sites.defects.empty')"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @row-click="onRowClick"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="list.failed.value"
                :title="t('partners.sites.defects.loadFailedTitle')"
                :message="t('partners.sites.defects.loadFailedMessage')"
                @retry="list.reload"
            />
            <div v-else-if="!list.loading.value">{{ t('partners.sites.defects.empty') }}</div>
        </template>
        <template #cell-owner="{ data }">
            <RouterLink :to="`/customers/${(data as Row).ownerId}`">{{
                (data as Row).owner
            }}</RouterLink>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
a {
    color: var(--el-color-primary);
    text-decoration: none;
}

a:hover,
a:focus-visible {
    text-decoration: underline;
}
</style>
